import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { applySummary, olderPart } from "../../src/lifecycle/compaction";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const BIG = "lorem ipsum ".repeat(8_400); // four of these pass 80 % of a 128k-token model

type Request = Parameters<ReplyStreamer["stream"]>[0];

async function setup(
  options: {
    summary?: string | Error;
    maskingEnabled?: boolean;
    compaction?: { auto: boolean; ratio: number };
  } = {},
) {
  const requests: Request[] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      if (request.outbound?.withoutTools) {
        if (options.summary instanceof Error) throw options.summary;
        onDelta(options.summary ?? "A summary.");
        return;
      }
      onDelta("The answer.");
    },
  };
  const api = createMemoryChatApi({ chats: [chat("c1", "Long", { model: "gpt-4" })] });
  for (let i = 0; i < 10; i++) {
    await api.addMessage(
      "c1",
      i % 2 === 0 ? "user" : "assistant",
      i === 0 ? `mail dana@acme.example ${BIG}` : i < 4 ? BIG : `short ${i}`,
    );
  }
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: options.maskingEnabled ?? false,
    compaction: () => options.compaction ?? { auto: true, ratio: 0.8 },
  });
  await store.getState().load();
  return { api, store, requests };
}

const turns = (requests: Request[]) => requests.filter((r) => !r.outbound?.withoutTools);
const summaries = (requests: Request[]) => requests.filter((r) => r.outbound?.withoutTools);

describe("E25_C11 older messages are summarized, the last stay word for word", () => {
  it("picks the older part and keeps the newest six", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      role: "user" as const,
      text: `m${i + 1}`,
    }));
    const part = olderPart(history);
    expect(part?.older.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(part?.upto).toBe(4);
    expect(olderPart(history.slice(0, 6))).toBeNull();
  });

  it("sends the summary and the newest messages instead of the whole history", async () => {
    const { store, requests } = await setup();
    await store.getState().sendMessage("and now?");
    expect(summaries(requests)).toHaveLength(1);
    const sent = turns(requests)[0]?.outbound?.messages ?? [];
    const text = JSON.stringify(sent);
    expect(text).toContain("A summary.");
    expect(text).not.toContain("lorem ipsum");
    expect(text).toContain("short 9");
    expect(text).toContain("and now?");
  });
});

describe("E25_C12 the summary is saved and reused", () => {
  it("saves the summary with the last covered id and does not summarize again", async () => {
    const { api, store, requests } = await setup();
    await store.getState().sendMessage("one");
    const saved = await api.getSummary("c1");
    expect(saved?.text).toBe("A summary.");
    expect(saved?.upto).toBeGreaterThan(0);
    await store.getState().sendMessage("two");
    expect(summaries(requests)).toHaveLength(1);
    expect(JSON.stringify(turns(requests)[1]?.outbound?.messages)).toContain("A summary.");
  });

  it("applies a saved summary to the history", () => {
    const history = [1, 2, 3].map((id) => ({ id, role: "user" as const, text: `m${id}` }));
    const applied = applySummary(history, { text: "S", upto: 2 });
    expect(applied.map((m) => m.text)).toEqual([
      "Summary of the earlier part of this conversation:\nS",
      "m3",
    ]);
    expect(applySummary(history, null)).toHaveLength(3);
  });
});

describe("E25_C13 the messages stay and the request is what was sent", () => {
  it("keeps every original message", async () => {
    const { api, store } = await setup();
    await store.getState().sendMessage("one");
    const all = await api.listMessages("c1");
    expect(all.filter((m) => m.text.includes(BIG))).toHaveLength(4);
    expect(store.getState().messagesByChat.c1?.length).toBe(all.length);
  });
});

describe("E25_C14 masking and failure", () => {
  it("masks what goes into the summary request", async () => {
    const { store, requests } = await setup({ maskingEnabled: true });
    await store.getState().sendMessage("go on");
    expect(JSON.stringify(summaries(requests)[0]?.outbound?.messages)).not.toContain(
      "dana@acme.example",
    );
  });

  it("leaves the request unchanged and shows an error when the summary fails", async () => {
    const { api, store, requests } = await setup({ summary: new Error("down") });
    await store.getState().sendMessage("one");
    expect(await api.getSummary("c1")).toBeNull();
    const sent = JSON.stringify(turns(requests)[0]?.outbound?.messages);
    expect(sent).toContain("lorem ipsum"); // the whole history went
    expect(store.getState().answerErrors.c1).toMatch(/summar/i);
  });
});

describe("E25_C16 Compact now summarizes at once and the marker data is kept", () => {
  it("summarizes without sending a turn and keeps the summary for the marker", async () => {
    const { store, requests } = await setup({ compaction: { auto: false, ratio: 0.8 } });
    await store.getState().loadMessages("c1");
    await store.getState().compactNow("c1");
    expect(summaries(requests)).toHaveLength(1);
    expect(turns(requests)).toHaveLength(0);
    expect(store.getState().summaryByChat.c1?.text).toBe("A summary.");
  });

  it("says so when there are too few messages", async () => {
    const api = createMemoryChatApi({ chats: [chat("c1", "Short", { model: "gpt-4" })] });
    await api.addMessage("c1", "user", "hi");
    const streamer: ReplyStreamer = { stream: async () => undefined };
    const store = createAppStore(api, streamer, {
      registry: new VaultRegistry(noStorage),
      maskingEnabled: false,
    });
    await store.getState().load();
    await store.getState().loadMessages("c1");
    await store.getState().compactNow("c1");
    expect(store.getState().answerErrors.c1).toContain("too few messages");
  });
});

describe("E25_C17 the automatic switch is respected", () => {
  it("sends the whole chat when it is off", async () => {
    const { store, requests } = await setup({ compaction: { auto: false, ratio: 0.8 } });
    await store.getState().sendMessage("and now?");
    expect(summaries(requests)).toHaveLength(0);
    expect(JSON.stringify(turns(requests)[0]?.outbound?.messages)).toContain("lorem ipsum");
  });
});
