import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(options: { ask: (prompt: string) => Promise<string | null> }) {
  const requests: unknown[] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      onDelta("answer");
    },
  };
  const api = createMemoryChatApi({ chats: [chat("c1", "Chat")] });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
    localModel: () => ({ ask: options.ask, skill: "" }),
  });
  return { store, requests };
}

describe("E08_C26 the sent message shows at once while the local model is still working", () => {
  it("shows the user's message and a waiting answer before the request is prepared", async () => {
    let release: (answer: string | null) => void = () => undefined;
    const { store } = setup({ ask: () => new Promise((resolve) => (release = resolve)) });
    await store.getState().load();

    const sending = store.getState().sendMessage("tell Dana Reyes");
    await new Promise((resolve) => setTimeout(resolve, 20));

    const shown = store.getState().messagesByChat.c1 ?? [];
    expect(
      shown.map((message) => [message.role, message.text, message.streaming ?? false]),
    ).toEqual([
      ["user", "tell Dana Reyes", false],
      ["assistant", "", true],
    ]);
    expect(store.getState().answeringChatIds).toEqual(["c1"]);

    release("[]");
    await sending;
    expect((store.getState().messagesByChat.c1 ?? []).map((message) => message.text)).toEqual([
      "tell Dana Reyes",
      "answer",
    ]);
    expect(store.getState().answeringChatIds).toEqual([]);
  });

  it("sends nothing when Stop is pressed while the local model is still working", async () => {
    const { store, requests } = setup({ ask: () => new Promise(() => undefined) });
    await store.getState().load();

    const sending = store.getState().sendMessage("tell Dana Reyes");
    await new Promise((resolve) => setTimeout(resolve, 20));
    store.getState().stopStreaming();
    await sending;

    expect(requests).toHaveLength(0);
    expect(store.getState().answeringChatIds).toEqual([]);
    expect((store.getState().messagesByChat.c1 ?? []).map((message) => message.text)).toEqual([
      "tell Dana Reyes",
    ]);
  });
});
