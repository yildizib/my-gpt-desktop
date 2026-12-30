import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { DEFAULT_EXPORT } from "../../src/lifecycle/export-chat";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore, MAX_WINDOW, PAGE_SIZE } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

type Request = Parameters<ReplyStreamer["stream"]>[0];

async function setup(count: number) {
  const requests: Request[] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      onDelta(request.outbound?.withoutTools ? "A summary." : "The answer.");
    },
  };
  const api = createMemoryChatApi({ chats: [chat("c1", "Big", { model: "gpt-4" })] });
  for (let i = 0; i < count; i++) {
    await api.addMessage("c1", i % 2 === 0 ? "user" : "assistant", `message ${i + 1}`);
  }
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: false,
    compaction: () => ({ auto: true, ratio: 0.8 }),
    choosePath: async () => "/tmp/big.md",
  });
  await store.getState().load();
  return { api, store, requests };
}

const ids = (store: Awaited<ReturnType<typeof setup>>["store"]) =>
  (store.getState().messagesByChat.c1 ?? []).map((message) => message.id);

describe("E26_C11 opening a big chat loads only its last page", () => {
  it("holds the last 50 messages and knows there are older ones", async () => {
    const { store } = await setup(120);
    await store.getState().loadMessages("c1");
    expect(ids(store)).toHaveLength(PAGE_SIZE);
    expect(ids(store)[0]).toBe(71);
    expect(ids(store)[PAGE_SIZE - 1]).toBe(120);
    expect(store.getState().hasOlderByChat.c1).toBe(true);
  });

  it("a short chat is read whole and has nothing older", async () => {
    const { store } = await setup(7);
    await store.getState().loadMessages("c1");
    expect(ids(store)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(store.getState().hasOlderByChat.c1).toBe(false);
  });
});

describe("E26_C12 older pages are added at the start, a long window is cut back", () => {
  it("adds the page before the window, then stops at the first message", async () => {
    const { store } = await setup(120);
    await store.getState().loadMessages("c1");
    await store.getState().loadOlder("c1");
    expect(ids(store)).toHaveLength(100);
    expect(ids(store)[0]).toBe(21);
    await store.getState().loadOlder("c1");
    expect(ids(store)[0]).toBe(1);
    expect(ids(store)).toHaveLength(120);
    expect(store.getState().hasOlderByChat.c1).toBe(false);
    // nothing older: a further call reads nothing
    await store.getState().loadOlder("c1");
    expect(ids(store)).toHaveLength(120);
  });

  it("two calls at once read the older page only once", async () => {
    const { store } = await setup(200);
    await store.getState().loadMessages("c1");
    await Promise.all([store.getState().loadOlder("c1"), store.getState().loadOlder("c1")]);
    expect(ids(store)).toHaveLength(100);
    expect(new Set(ids(store)).size).toBe(100);
  });

  it("cuts a window over 300 to its last page and leaves a smaller one", async () => {
    const { store } = await setup(400);
    await store.getState().loadMessages("c1");
    for (let i = 0; i < 6; i++) await store.getState().loadOlder("c1");
    expect(ids(store)).toHaveLength(350);
    store.getState().trimMessages("c1");
    expect(ids(store)).toHaveLength(PAGE_SIZE);
    expect(ids(store)[PAGE_SIZE - 1]).toBe(400);
    expect(store.getState().hasOlderByChat.c1).toBe(true);
    await store.getState().loadOlder("c1");
    expect(ids(store)).toHaveLength(100);
    store.getState().trimMessages("c1");
    expect(ids(store)).toHaveLength(100);
    expect(MAX_WINDOW).toBe(300);
  });
});

describe("E26_C13 send, compact and export work with one page loaded", () => {
  it("the model gets the messages before the window, read from the core", async () => {
    const { store, requests } = await setup(120);
    await store.getState().loadMessages("c1");
    await store.getState().sendMessage("and now?", "c1");
    const sent = JSON.stringify(requests[requests.length - 1]?.outbound?.messages);
    expect(sent).toContain('message 1"');
    expect(sent).toContain("message 70");
    expect(sent).toContain("and now?");
    // the window grew by the turn only
    expect(ids(store)).toHaveLength(PAGE_SIZE + 2);
  });

  it("a chat sent to before it was opened shows only its last page", async () => {
    const { store } = await setup(120);
    await store.getState().sendMessage("first look", "c1");
    expect(ids(store)).toHaveLength(PAGE_SIZE + 2);
    expect(store.getState().hasOlderByChat.c1).toBe(true);
  });

  it("/compact summarizes the messages before the window", async () => {
    const { api, store, requests } = await setup(120);
    await store.getState().loadMessages("c1");
    await store.getState().compactNow("c1");
    const asked = JSON.stringify(requests[0]?.outbound?.messages);
    expect(asked).toContain('message 1"');
    const segments = await api.listSummaries("c1");
    expect(segments).toHaveLength(1);
    expect(segments[0]?.fromId).toBe(1);
  });

  it("the export holds every message, not just the window", async () => {
    const { api, store } = await setup(120);
    await store.getState().loadMessages("c1");
    expect(await store.getState().exportChat("c1", DEFAULT_EXPORT)).toBe("saved");
    const written = JSON.stringify(api.written[0]?.entries);
    expect(written).toContain("message 1\\n");
    expect(written).toContain("message 120");
  });
});
