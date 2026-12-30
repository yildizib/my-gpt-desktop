import { describe, expect, it, vi } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

interface Round {
  text?: string;
  call?: { id: string; name: string; arguments: string };
}

async function setup(rounds: Round[], runTool = async () => "ok", maxToolRounds?: number) {
  const requests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  let next = 0;
  const streamer: ReplyStreamer = {
    async stream(request, signal, onDelta, onToolCall) {
      requests.push(structuredClone(request));
      const round = rounds[next++] ?? {};
      if (round.text) onDelta(round.text);
      if (round.call) onToolCall?.(round.call);
      if (round.text === undefined && !round.call) {
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      }
    },
  };
  const calls: [string, string][] = [];
  const store = createAppStore(createMemoryChatApi({ chats: [chat("c1", "Chat")] }), streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
    runTool: async (name, args) => {
      calls.push([name, args]);
      return runTool();
    },
    maxToolRounds,
  });
  await store.getState().load();
  return { store, requests, calls };
}

const ssh = (args: object) => ({
  id: "call_1",
  name: "ssh",
  arguments: JSON.stringify(args),
});

describe("E06 tool calls in the send flow", () => {
  it("E06_C4 shows the masked and the real call and runs nothing before the user allows it", async () => {
    const { store, calls } = await setup([{ call: ssh({ to: "<EMAIL_1>" }) }, { text: "done" }]);

    const sending = store.getState().sendMessage("check dana@acme.example");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());

    expect(store.getState().pendingApproval).toMatchObject({
      name: "ssh",
      maskedArguments: { to: "<EMAIL_1>" },
      realArguments: { to: "dana@acme.example" },
    });
    expect(calls).toEqual([]);
    store.getState().answerApproval(true);
    await sending;
    expect(calls).toEqual([["ssh", JSON.stringify({ to: "dana@acme.example" })]]);
  });

  it("E06_C5 a denied call is told to the model and the answer goes on", async () => {
    const { store, requests, calls } = await setup([{ call: ssh({}) }, { text: "ok, not run" }]);

    const sending = store.getState().sendMessage("run it");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
    store.getState().answerApproval(false);
    await sending;

    expect(calls).toEqual([]);
    const second = requests[1]?.outbound?.messages ?? [];
    expect(second.map((message) => message.role)).toEqual(["user", "assistant", "tool"]);
    expect(second[2]?.content).toContain("denied");
    expect(second[2]?.toolCallId).toBe("call_1");
    expect(second[1]?.toolCalls?.[0]).toMatchObject({ id: "call_1", name: "ssh" });
    expect(store.getState().answerErrors).toEqual({});
  });

  it("E06_C6 the loop stops with a visible error after the maximum number of rounds", async () => {
    const { store } = await setup(
      [{ call: ssh({}) }, { call: ssh({}) }, { call: ssh({}) }],
      undefined,
      2,
    );

    const sending = store.getState().sendMessage("loop");
    for (let round = 0; round < 2; round++) {
      await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
      store.getState().answerApproval(true);
      await vi.waitFor(() => expect(store.getState().pendingApproval).toBeNull());
    }
    await sending;

    expect(store.getState().answerErrors.c1).toContain("stopped after 2 rounds");
  });

  it("E06_C7 a result with a sensitive value is masked before the model sees it and shown real", async () => {
    const { store, requests } = await setup(
      [{ call: ssh({}) }, { text: "the host is <IP_1>" }],
      async () => "listening on 10.1.2.3",
    );

    const sending = store.getState().sendMessage("what is listening");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
    store.getState().answerApproval(true);
    await sending;

    const toolMessage = requests[1]?.outbound?.messages.find((message) => message.role === "tool");
    expect(toolMessage?.content).toBe("listening on <IP_1>");
    const last = (store.getState().messagesByChat.c1 ?? []).slice(-1)[0];
    expect(last?.text).toBe("the host is 10.1.2.3");
  });

  it("E06_C14 host names and addresses in a tool result reach the model as placeholders", async () => {
    const { store, requests } = await setup(
      [{ call: ssh({}) }, { text: "ok" }],
      async () => "db1.corp is at 10.1.2.3",
    );

    const sending = store.getState().sendMessage("where is it");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
    store.getState().answerApproval(true);
    await sending;

    const toolMessage = requests[1]?.outbound?.messages.find((message) => message.role === "tool");
    expect(toolMessage?.content).not.toContain("db1.corp");
    expect(toolMessage?.content).not.toContain("10.1.2.3");
  });

  it("E06_C8 Stop while a call waits ends the loop and sends nothing more", async () => {
    const { store, requests, calls } = await setup([{ call: ssh({}) }, { text: "never" }]);

    const sending = store.getState().sendMessage("go");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
    store.getState().stopStreaming();
    await sending;

    expect(store.getState().pendingApproval).toBeNull();
    expect(calls).toEqual([]);
    expect(requests).toHaveLength(1);
    expect(store.getState().answeringChatIds).toEqual([]);
  });
});
