import { describe, expect, it } from "vitest";
import { composerKeyAction } from "../../src/features/chat/composer-keys";
import { isNearBottom } from "../../src/features/chat/scroll";
import { PROMPT_SUGGESTIONS } from "../../src/features/chat/suggestions";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

async function openChatWith(streamer: ReturnType<typeof scriptedStreamer>) {
  const api = createMemoryChatApi({ chats: [chat("c1", "First")] });
  const store = createAppStore(api, streamer);
  await store.getState().load();
  return { api, store };
}

const texts = (store: Awaited<ReturnType<typeof openChatWith>>["store"]) =>
  (store.getState().messagesByChat.c1 ?? []).map((message) => `${message.role}:${message.text}`);

const lastMessage = <T>(items: T[] | undefined) => items?.[items.length - 1];

async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 200 && !condition(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(condition()).toBe(true);
}

describe("Streaming a reply", () => {
  it("E02_C12 deltas are appended to the visible answer in order and the full answer is saved", async () => {
    const { api, store } = await openChatWith(scriptedStreamer(["Hel", "lo ", "world"]));
    const seen: string[] = [];
    store.subscribe((state) => {
      const last = lastMessage(state.messagesByChat.c1);
      if (last?.streaming && last.text !== "") seen.push(last.text);
    });

    await store.getState().sendMessage("Hi");

    expect(seen).toEqual(["Hel", "Hello ", "Hello world"]);
    expect(texts(store)).toEqual(["user:Hi", "assistant:Hello world"]);
    expect(api.saved.map((message) => message.text)).toEqual(["Hi", "Hello world"]);
    expect(store.getState().answeringChatIds).toEqual([]);
  });

  it("E02_C15 stopping a stream keeps and saves the partial answer", async () => {
    const { api, store } = await openChatWith(
      scriptedStreamer(["Part", "ial"], { holdOpen: true }),
    );

    const sending = store.getState().sendMessage("Tell me");
    await until(() => lastMessage(store.getState().messagesByChat.c1)?.text === "Partial");
    expect(store.getState().answeringChatIds).toEqual(["c1"]);
    store.getState().stopStreaming();
    await sending;

    expect(texts(store)).toEqual(["user:Tell me", "assistant:Partial"]);
    expect(api.saved.map((message) => message.text)).toEqual(["Tell me", "Partial"]);
    expect(store.getState().answeringChatIds).toEqual([]);
    expect(store.getState().answerErrors).toEqual({});
  });

  it("E02_C15 a stream that fails keeps what arrived and reports the error", async () => {
    const { api, store } = await openChatWith(
      scriptedStreamer(["Half"], { failWith: new Error("connection lost") }),
    );

    await store.getState().sendMessage("Hi");

    expect(api.saved.map((message) => message.text)).toEqual(["Hi", "Half"]);
    expect(store.getState().answerErrors.c1).toBe("connection lost");
    expect(store.getState().answeringChatIds).toEqual([]);
  });

  it("a stream that produced nothing leaves no empty answer behind", async () => {
    const { store } = await openChatWith(
      scriptedStreamer([], { failWith: new Error("no provider") }),
    );

    await store.getState().sendMessage("Hi");

    expect(texts(store)).toEqual(["user:Hi"]);
  });

  it("a second message is ignored while an answer is streaming, and blank text is ignored", async () => {
    const { api, store } = await openChatWith(scriptedStreamer(["A"], { holdOpen: true }));

    const sending = store.getState().sendMessage("First");
    await until(() => texts(store).includes("assistant:A"));
    expect(store.getState().answeringChatIds).toEqual(["c1"]);
    await store.getState().sendMessage("Second");
    store.getState().stopStreaming();
    await sending;
    await store.getState().sendMessage("   ");

    expect(api.saved.map((message) => message.text)).toEqual(["First", "A"]);
  });

  it("messages saved earlier are loaded when a chat is opened", async () => {
    const { api, store } = await openChatWith(scriptedStreamer([]));
    await api.addMessage("c1", "user", "Earlier");

    await store.getState().loadMessages("c1");

    expect(texts(store)).toEqual(["user:Earlier"]);
  });
});

describe("Empty chat and composer", () => {
  it("E02_C24 choosing a prompt suggestion sends it as the first message", async () => {
    const { store } = await openChatWith(scriptedStreamer(["Sure."]));
    const suggestion = PROMPT_SUGGESTIONS[0];
    expect(PROMPT_SUGGESTIONS.length).toBeGreaterThan(0);
    expect(suggestion).toBeDefined();

    await store.getState().sendMessage(suggestion?.prompt ?? "");

    expect(store.getState().messagesByChat.c1?.[0]).toMatchObject({
      role: "user",
      text: suggestion?.prompt,
    });
  });

  it("E02_C25 Enter sends and Shift+Enter inserts a new line", () => {
    expect(composerKeyAction({ key: "Enter", shiftKey: false, isComposing: false })).toBe("send");
    expect(composerKeyAction({ key: "Enter", shiftKey: true, isComposing: false })).toBe("newline");
    expect(composerKeyAction({ key: "a", shiftKey: false, isComposing: false })).toBeNull();
  });

  it("E02_C25 Enter while an input method is composing does not send", () => {
    expect(composerKeyAction({ key: "Enter", shiftKey: false, isComposing: true })).toBeNull();
  });
});

describe("Following the newest text", () => {
  it("E02_C16 the view follows new text only while it is at or near the bottom", () => {
    expect(isNearBottom(900, 100, 1000)).toBe(true);
    expect(isNearBottom(870, 100, 1000)).toBe(true);
    expect(isNearBottom(400, 100, 1000)).toBe(false);
  });
});
