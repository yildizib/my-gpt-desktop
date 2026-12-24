import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function recordingStreamer(deltas: string[]) {
  const requests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      for (const delta of deltas) onDelta(delta);
    },
  };
  return { streamer, requests };
}

async function setup(deltas: string[], maskingEnabled = true) {
  const api = createMemoryChatApi({ chats: [chat("c1", "Chat")] });
  const { streamer, requests } = recordingStreamer(deltas);
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled,
  });
  await store.getState().load();
  return { api, store, requests };
}

describe("E03_C18 masking in the send flow", () => {
  it("sends placeholders, shows the real value in the answer and stores the raw text", async () => {
    const { api, store, requests } = await setup(["write to <EMA", "IL_1> now"]);

    await store.getState().sendMessage("mail dana@acme.example");

    expect(requests[0]?.outbound?.messages).toEqual([{ role: "user", content: "mail <EMAIL_1>" }]);
    expect(requests[0]?.outbound?.turnMessageId).toBeGreaterThan(0);
    const saved = await api.listMessages("c1");
    expect(saved.map((message) => message.text)).toEqual([
      "mail dana@acme.example",
      "write to dana@acme.example now",
    ]);
    expect(store.getState().vaultByChat.c1).toEqual([["<EMAIL_1>", "dana@acme.example"]]);
  });

  it("shows a placeholder that never completed as it came", async () => {
    const { api, store } = await setup(["cut <EMAIL_"]);
    await store.getState().sendMessage("hello");
    const saved = await api.listMessages("c1");
    expect(saved[saved.length - 1]?.text).toBe("cut <EMAIL_");
  });
});

describe("E03_C23 masking switched off", () => {
  it("sends the messages as typed", async () => {
    const { store, requests } = await setup(["ok"], false);
    await store.getState().sendMessage("mail dana@acme.example");
    expect(requests[0]?.outbound?.messages).toEqual([
      { role: "user", content: "mail dana@acme.example" },
    ]);
  });

  it("can be switched on and off, and tells the owner of the saved setting", async () => {
    const saved: boolean[] = [];
    const api = createMemoryChatApi({ chats: [chat("c1", "Chat")] });
    const store = createAppStore(api, recordingStreamer([]).streamer, {
      registry: new VaultRegistry(noStorage),
      maskingEnabled: true,
      saveMaskingEnabled: (enabled) => saved.push(enabled),
    });
    store.getState().setMaskingEnabled(false);
    store.getState().setMaskingEnabled(true);
    expect(saved).toEqual([false, true]);
    expect(store.getState().maskingEnabled).toBe(true);
  });
});
