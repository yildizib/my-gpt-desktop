import { describe, expect, it, vi } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { type CompactingState, createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const BIG = "lorem ipsum ".repeat(8_400); // four of these pass 80 % of a 128k-token model
const SUMMARY = "word ".repeat(400).trim();

type Request = Parameters<ReplyStreamer["stream"]>[0];

/**
 * A streamer whose summaries arrive in ten parts; `hold` keeps a summary open until it is stopped,
 * and a turn is answered with "the answer".
 */
function streamerOf(options: { hold?: boolean; requests: Request[] }): ReplyStreamer {
  return {
    async stream(request, signal, onDelta) {
      options.requests.push(request);
      if (!request.outbound?.withoutTools) {
        onDelta("the answer");
        return;
      }
      const words = SUMMARY.split(" ");
      for (let part = 0; part < 10; part++) {
        await new Promise((resolve) => setTimeout(resolve, 1));
        onDelta(`${words.slice(part * 40, part * 40 + 40).join(" ")} `);
      }
      if (options.hold) {
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      }
    },
  };
}

async function setup(options: { hold?: boolean; auto?: boolean } = {}) {
  const api = createMemoryChatApi({ chats: [chat("c1", "Chat", { model: "gpt-4" })] });
  for (let i = 0; i < 10; i++) {
    await api.addMessage("c1", i % 2 === 0 ? "user" : "assistant", i < 4 ? BIG : `short ${i}`);
  }
  const requests: Request[] = [];
  const store = createAppStore(api, streamerOf({ hold: options.hold, requests }), {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: false,
    compaction: () => ({ auto: options.auto ?? false, ratio: 0.8 }),
  });
  await store.getState().load();
  await store.getState().loadMessages("c1");
  const seen: CompactingState[] = [];
  store.subscribe((state) => {
    const now = state.compactingByChat.c1;
    if (now && now !== seen[seen.length - 1]) seen.push(now);
  });
  return { api, store, requests, seen };
}

describe("E27_C9 a compaction shows its progress and can be stopped", () => {
  it("grows its percentage as the summary arrives and ends the line when done", async () => {
    const { store, seen } = await setup();
    await store.getState().compactNow("c1");
    expect(seen[0]).toEqual({ phase: "summary", percent: 0 });
    const percents = seen.map((item) => item.percent);
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
    expect(Math.max(...percents)).toBeGreaterThan(0);
    expect(Math.max(...percents)).toBeLessThan(100);
    expect(store.getState().compactingByChat.c1).toBeUndefined();
  });

  it("says Merging summaries during a roll-up", async () => {
    const { api, store, seen } = await setup();
    for (let round = 0; round < 5; round++) {
      await api.addMessage("c1", "user", `question ${round}`);
      await api.addMessage("c1", "assistant", `answer ${round}`);
      await store.getState().compactNow("c1");
    }
    expect(seen.some((item) => item.phase === "merge")).toBe(true);
  });

  it("Stop ends it, saves nothing and shows no error", async () => {
    const { api, store } = await setup({ hold: true });
    const running = store.getState().compactNow("c1");
    await vi.waitFor(() =>
      expect(store.getState().compactingByChat.c1?.percent).toBeGreaterThan(0),
    );
    store.getState().stopCompacting("c1");
    await running;
    expect(await api.listSummaries("c1")).toEqual([]);
    expect(await api.listCompactions("c1", 0)).toEqual([]);
    expect(store.getState().compactionsByChat.c1 ?? []).toEqual([]);
    expect(store.getState().answerErrors.c1).toBeUndefined();
    expect(store.getState().compactingByChat.c1).toBeUndefined();
  });

  it("a stop on send ends only the compaction: the message still goes, uncompacted", async () => {
    const { api, store, requests } = await setup({ hold: true, auto: true });
    const sending = store.getState().sendMessage("next", "c1");
    await vi.waitFor(() => expect(store.getState().compactingByChat.c1).toBeDefined());
    store.getState().stopCompacting("c1");
    await sending;
    const turn = requests.find((request) => !request.outbound?.withoutTools);
    expect(turn?.outbound?.messages.length).toBe(11);
    expect(await api.listSummaries("c1")).toEqual([]);
    expect(store.getState().answerErrors.c1).toBeUndefined();
  });
});

describe("E27_C10 a compaction leaves a card that stays and is never sent", () => {
  it("keeps the card after the newest message, also after the chat is opened again", async () => {
    const { api, store } = await setup();
    await store.getState().compactNow("c1");
    const [card] = store.getState().compactionsByChat.c1 ?? [];
    expect(card?.afterId).toBe(10);
    expect(card?.text).toBe(SUMMARY);
    expect(card?.beforeTokens).toBeGreaterThan(card?.afterTokens ?? Number.POSITIVE_INFINITY);

    const again = createAppStore(api, streamerOf({ requests: [] }), {
      registry: new VaultRegistry(noStorage),
      maskingEnabled: false,
    });
    await again.getState().load();
    await again.getState().loadMessages("c1");
    expect(again.getState().compactionsByChat.c1).toEqual([card]);
  });

  it("the next request carries the summary once and no card", async () => {
    const { store, requests } = await setup();
    await store.getState().compactNow("c1");
    await store.getState().sendMessage("next", "c1");
    const turn = requests.find((request) => !request.outbound?.withoutTools);
    const texts = (turn?.outbound?.messages ?? []).map((item) => item.content);
    expect(texts.filter((text) => text.includes(SUMMARY))).toHaveLength(1);
    expect(texts.some((text) => text.includes("Chat compacted"))).toBe(false);
  });

  it("an automatic compaction on send leaves the same card", async () => {
    const { store } = await setup({ auto: true });
    await store.getState().sendMessage("next", "c1");
    const [card] = store.getState().compactionsByChat.c1 ?? [];
    expect(card?.afterId).toBe(11);
    expect(card?.text).toBe(SUMMARY);
  });
});
