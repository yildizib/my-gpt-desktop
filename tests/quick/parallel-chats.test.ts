import { describe, expect, it, vi } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

type StreamRequest = Parameters<ReplyStreamer["stream"]>[0];

/** One running request of a chat; the test decides when it says something, calls a tool or ends. */
interface Running {
  request: StreamRequest;
  say(text: string): void;
  callTool(name: string): void;
  end(): void;
  fail(reason: string): void;
}

async function setup(options: { ask?: (prompt: string) => Promise<string | null> } = {}) {
  const running: Record<string, Running[]> = {};
  const streamer: ReplyStreamer = {
    stream: (request, signal, onDelta, onToolCall) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => resolve());
        const list = running[request.chatId] ?? [];
        running[request.chatId] = list;
        list.push({
          request,
          say: onDelta,
          callTool: (name) => onToolCall?.({ id: `call-${name}`, name, arguments: "{}" }),
          end: resolve,
          fail: (reason) => reject(new Error(reason)),
        });
      }),
  };
  const toolRuns: string[] = [];
  const api = createMemoryChatApi({
    chats: [chat("a", "Alpha"), chat("b", "Beta"), chat("c", "Gamma")],
  });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
    localModel: options.ask ? () => ({ ask: options.ask as never, skill: "" }) : undefined,
    runTool: async (name) => {
      toolRuns.push(name);
      return "ok";
    },
  });
  await store.getState().load();

  /** Opens the chat and sends; resolves when the request of that round has reached the model. */
  async function send(chatId: string, text: string) {
    store.getState().openChat(chatId);
    const done = store.getState().sendMessage(text);
    return { done, request: await nextRequest(chatId, 1) };
  }
  async function nextRequest(chatId: string, count: number): Promise<Running> {
    await vi.waitFor(() => expect(running[chatId]).toHaveLength(count));
    return running[chatId]?.[count - 1] as Running;
  }
  const texts = (chatId: string) =>
    (store.getState().messagesByChat[chatId] ?? []).map((item) => `${item.role}:${item.text}`);
  const saved = async (chatId: string) =>
    (await api.listMessages(chatId)).map((item) => `${item.role}:${item.text}`);
  return { api, store, running, toolRuns, send, nextRequest, texts, saved };
}

const file = (name: string, text: string) => new File([text], name);

describe("E21_C11 several chats are answered at the same time", () => {
  for (const first of ["a", "b"] as const) {
    it(`both answers arrive complete in their own chat when "${first}" ends first`, async () => {
      const { store, send, texts, saved } = await setup();
      const a = await send("a", "to alpha");
      const b = await send("b", "to beta");
      expect(store.getState().answeringChatIds).toEqual(["a", "b"]);

      a.request.say("A1 ");
      b.request.say("B1 ");
      a.request.say("A2");
      b.request.say("B2");
      const [ends, stays] = first === "a" ? [a, b] : [b, a];
      ends.request.end();
      await ends.done;
      expect(store.getState().answeringChatIds).toEqual([first === "a" ? "b" : "a"]);
      stays.request.end();
      await stays.done;

      expect(store.getState().answeringChatIds).toEqual([]);
      expect(texts("a")).toEqual(["user:to alpha", "assistant:A1 A2"]);
      expect(texts("b")).toEqual(["user:to beta", "assistant:B1 B2"]);
      expect(await saved("a")).toEqual(texts("a"));
      expect(await saved("b")).toEqual(texts("b"));
    });
  }

  it("opening a chat reads its messages while another chat is answered, not its own running answer", async () => {
    const { api, store, send, texts } = await setup();
    await api.addMessage("b", "user", "older");
    const a = await send("a", "hello");
    a.request.say("half");
    await store.getState().loadMessages("b");
    await store.getState().loadMessages("a");
    expect(texts("b")).toEqual(["user:older"]);
    expect(texts("a")).toEqual(["user:hello", "assistant:half"]);
  });

  it("a slow read of the messages does not wipe an answer that started meanwhile", async () => {
    const { api, store, send, texts } = await setup();
    await api.addMessage("a", "user", "older");
    // the open chat reads its last page (E26-C11)
    const listPage = api.listMessagesPage.bind(api);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    api.listMessagesPage = async (chatId, beforeId, limit) => {
      const read = await listPage(chatId, beforeId, limit);
      api.listMessagesPage = listPage; // only the first read is slow
      await held;
      return read;
    };
    store.getState().openChat("a");
    const loading = store.getState().loadMessages("a");
    await vi.waitFor(() => expect(api.listMessagesPage).toBe(listPage));
    const a = await send("a", "new");
    a.request.say("half");
    release();
    await loading;

    expect(texts("a")).toEqual(["user:older", "user:new", "assistant:half"]);
    // the model was given the older message too
    expect(a.request.request.outbound?.messages.map((item) => item.content)).toEqual([
      "older",
      "new",
    ]);
  });
});

describe("E21_C12 Stop, a failure and a deletion stay in their chat", () => {
  it("Stop ends only the answer of the open chat", async () => {
    const { store, send, texts } = await setup();
    const a = await send("a", "one");
    const b = await send("b", "two");
    a.request.say("A");
    b.request.say("B");
    store.getState().stopStreaming();
    await b.done;
    expect(store.getState().answeringChatIds).toEqual(["a"]);
    a.request.say("A");
    a.request.end();
    await a.done;
    expect(texts("a")).toEqual(["user:one", "assistant:AA"]);
    expect(texts("b")).toEqual(["user:two", "assistant:B"]);
  });

  it("Stop in a chat that is not answered stops nothing", async () => {
    const { store, send } = await setup();
    await send("a", "one");
    store.getState().openChat("b");
    store.getState().stopStreaming();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(store.getState().answeringChatIds).toEqual(["a"]);
  });

  it("the error of an answer is kept with its chat and outlives the success of another", async () => {
    const { store, send } = await setup();
    const a = await send("a", "one");
    const b = await send("b", "two");
    a.request.fail("limit reached");
    await a.done;
    b.request.say("fine");
    b.request.end();
    await b.done;
    await store.getState().loadMessages("b");
    expect(store.getState().answerErrors).toEqual({ a: "limit reached" });

    store.getState().clearAnswerError("a");
    expect(store.getState().answerErrors).toEqual({});
  });

  it("the next message of the chat clears its error", async () => {
    const { store, send, nextRequest } = await setup();
    const a = await send("a", "one");
    a.request.fail("limit reached");
    await a.done;
    void store.getState().sendMessage("again");
    await nextRequest("a", 2);
    expect(store.getState().answerErrors).toEqual({});
  });

  it("deleting a chat ends its answer without an error and leaves the other alone", async () => {
    const { api, store, send, texts } = await setup();
    const addMessage = api.addMessage.bind(api);
    api.addMessage = async (chatId, role, text) => {
      const exists = (await api.listChats()).some((item) => item.id === chatId);
      if (!exists) throw new Error("FOREIGN KEY constraint failed");
      return addMessage(chatId, role, text);
    };
    const a = await send("a", "one");
    const b = await send("b", "two");
    a.request.say("half");
    b.request.say("B");
    await store.getState().deleteChat("a");
    await a.done;
    expect(store.getState().answerErrors).toEqual({});
    expect(store.getState().error).toBeNull();
    expect(store.getState().answeringChatIds).toEqual(["b"]);
    b.request.end();
    await b.done;
    expect(texts("b")).toEqual(["user:two", "assistant:B"]);
  });
});

describe("E21_C13 tool approvals of several chats wait in line", () => {
  async function twoWaiting() {
    const kit = await setup();
    const a = await kit.send("a", "one");
    const b = await kit.send("b", "two");
    a.request.callTool("tool-a");
    a.request.end();
    await vi.waitFor(() => expect(kit.store.getState().approvals).toHaveLength(1));
    b.request.callTool("tool-b");
    b.request.end();
    await vi.waitFor(() => expect(kit.store.getState().approvals).toHaveLength(2));
    return { ...kit, a, b };
  }

  it("shows them one after the other, each with its chat", async () => {
    const { store, toolRuns, nextRequest } = await twoWaiting();
    expect(store.getState().pendingApproval).toMatchObject({ chatId: "a", name: "tool-a" });
    store.getState().answerApproval(true);
    await nextRequest("a", 2);
    expect(toolRuns).toEqual(["tool-a"]);
    expect(store.getState().pendingApproval).toMatchObject({ chatId: "b", name: "tool-b" });
    store.getState().answerApproval(false);
    const second = await nextRequest("b", 2);
    expect(toolRuns).toEqual(["tool-a"]);
    expect(second.request.outbound?.messages.slice(-1)[0]?.content).toContain("denied");
  });

  it("an answer counts only for the call it was given for", async () => {
    const { store, toolRuns, nextRequest } = await twoWaiting();
    const seen = store.getState().pendingApproval?.id;
    store.getState().answerApproval(true, seen);
    store.getState().answerApproval(true, seen); // the second half of a double click
    await nextRequest("a", 2);
    expect(toolRuns).toEqual(["tool-a"]);
    expect(store.getState().pendingApproval).toMatchObject({ chatId: "b" });
  });

  it("the end of one chat neither approves nor denies the call of another", async () => {
    const { store, toolRuns, running, b } = await twoWaiting();
    store.getState().stopStreaming("b");
    await b.done;
    expect(store.getState().approvals.map((item) => item.chatId)).toEqual(["a"]);
    expect(running.a).toHaveLength(1); // still waiting for the user
    expect(toolRuns).toEqual([]);
  });

  it("a stopped chat asks for no further approval", async () => {
    const { store, send } = await setup();
    const a = await send("a", "one");
    a.request.callTool("first");
    a.request.callTool("second");
    a.request.end();
    await vi.waitFor(() => expect(store.getState().approvals).toHaveLength(1));
    store.getState().stopStreaming("a");
    await a.done;
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(store.getState().approvals).toEqual([]);
  });
});

describe("E21_C14 the check of the files belongs to its chat", () => {
  async function bothDeciding() {
    const kit = await setup();
    const { store } = kit;
    store.getState().openChat("a");
    await store.getState().addFiles([file("a.txt", "mail dana@acme.example")]);
    const sendingA = store.getState().sendWithReview("send a");
    await vi.waitFor(() => expect(store.getState().reviewByChat.a?.phase).toBe("decide"));
    store.getState().openChat("b");
    await store.getState().addFiles([file("b.txt", "host 10.1.2.3")]);
    const sendingB = store.getState().sendWithReview("send b");
    await vi.waitFor(() => expect(store.getState().reviewByChat.b?.phase).toBe("decide"));
    return { ...kit, sendingA, sendingB };
  }

  it("cancelling in one chat leaves the check of the other open", async () => {
    const { store, sendingB, sendingA, nextRequest, texts } = await bothDeciding();
    store.getState().answerReview("cancel"); // chat b is open
    expect(await sendingB).toBe(false);
    expect(store.getState().reviewByChat.b).toBeUndefined();
    expect(store.getState().reviewByChat.a?.files[0]?.name).toBe("a.txt");

    // chat b stays open, yet the message goes to the chat it was written in
    store.getState().answerReview("send", "a");
    const request = await nextRequest("a", 1);
    request.end();
    expect(await sendingA).toBe(true);
    expect(texts("a")[0]).toBe("user:send a");
    expect(texts("b")).toEqual([]);
  });

  it("refused files are reported in their own chat only", async () => {
    const { api, store } = await setup();
    api.addAttachment = async () => {
      throw new Error("too big");
    };
    store.getState().openChat("a");
    const adding = store.getState().addFiles([file("a.bin", "x")]);
    store.getState().openChat("b");
    await adding;
    expect(store.getState().attachmentErrorsByChat).toEqual({ a: ["too big"] });
    store.getState().clearAttachmentErrors("b");
    expect(store.getState().attachmentErrorsByChat).toEqual({ a: ["too big"] });
    store.getState().clearAttachmentErrors("a");
    expect(store.getState().attachmentErrorsByChat).toEqual({});
  });
});

describe("E21_C16 one chat sends one message at a time", () => {
  it("two sends in a row send once, also before the first one is saved", async () => {
    const { store, running, send, saved } = await setup();
    store.getState().openChat("a");
    const twice = store.getState().sendMessage("hello");
    const a = await send("a", "hello");
    expect(running.a).toHaveLength(1);
    a.request.end();
    await Promise.all([twice, a.done]);
    expect(await saved("a")).toEqual(["user:hello"]);
  });

  it("a second Enter during the file check starts no second check", async () => {
    const { store, nextRequest, running, saved } = await setup();
    store.getState().openChat("a");
    await store.getState().addFiles([file("a.txt", "mail dana@acme.example")]);
    const first = store.getState().sendWithReview("hello");
    const second = store.getState().sendWithReview("hello");
    expect(await second).toBe(false);
    await vi.waitFor(() => expect(store.getState().reviewByChat.a?.phase).toBe("decide"));
    store.getState().answerReview("send");
    (await nextRequest("a", 1)).end();
    expect(await first).toBe(true);
    expect(running.a).toHaveLength(1);
    expect(await saved("a")).toEqual(["user:hello"]);
  });
});
