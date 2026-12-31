import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import {
  MAX_PER_LEVEL,
  rollUpPlan,
  segmentCap,
  segmentTokens,
  splitDelta,
  withSegments,
} from "../../src/lifecycle/compaction";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { compactCommand } from "../../src/features/chat/composer-keys";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const BIG = "lorem ipsum ".repeat(8_400); // four of these pass 80 % of a 128k-token model

type Request = Parameters<ReplyStreamer["stream"]>[0];

async function setup(
  options: {
    summary?: string | Error;
    /** Only the merge of segments fails. */
    mergeFails?: boolean;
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
        const asked = request.outbound.messages[request.outbound.messages.length - 1]?.content;
        if (options.mergeFails && asked?.startsWith("Merge")) throw new Error("merge down");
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
  it("picks the older part and keeps the newest messages", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      text: `m${i + 1}`,
    }));
    // three fit the share; the third is an answer, so its question stays too
    const part = splitDelta(history, 3);
    expect(part?.older.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(part?.recent.map((m) => m.id)).toEqual([7, 8, 9, 10]);
    expect(part?.upto).toBe(6);
    expect(splitDelta(history.slice(0, 2), 0)).toBeNull();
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
    const saved = await api.listSummaries("c1");
    expect(saved.map((item) => item.text)).toEqual(["A summary."]);
    expect(saved[0]?.upto).toBeGreaterThan(0);
    await store.getState().sendMessage("two");
    expect(summaries(requests)).toHaveLength(1);
    expect(JSON.stringify(turns(requests)[1]?.outbound?.messages)).toContain("A summary.");
  });

  it("applies a saved summary to the history", () => {
    const history = [1, 2, 3].map((id) => ({ id, role: "user" as const, text: `m${id}` }));
    const applied = withSegments([{ id: 1, level: 0, fromId: 1, upto: 2, text: "S" }], history);
    expect(applied.map((m) => m.text)).toEqual([
      "Summary of the earlier part of this conversation:\n[messages 1–2]\nS",
      "m3",
    ]);
    expect(withSegments([], history)).toHaveLength(3);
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
    expect(await api.listSummaries("c1")).toEqual([]);
    const sent = JSON.stringify(turns(requests)[0]?.outbound?.messages);
    expect(sent).toContain("lorem ipsum"); // the whole history went
    expect(store.getState().answerErrors.c1).toMatch(/summar/i);
  });
});

describe("E26_C7 /compact summarizes at once and keeps the tokens before and after", () => {
  it("summarizes without sending a turn and keeps the summary for the marker", async () => {
    const { store, requests } = await setup({ compaction: { auto: false, ratio: 0.8 } });
    await store.getState().loadMessages("c1");
    await store.getState().compactNow("c1");
    expect(summaries(requests)).toHaveLength(1);
    expect(turns(requests)).toHaveLength(0);
    expect(store.getState().summariesByChat.c1?.map((item) => item.text)).toEqual(["A summary."]);
    // since E27 the tokens before and after are on the compaction's card, not in a note
    const [card] = store.getState().compactionsByChat.c1 ?? [];
    expect(card?.text).toBe("A summary.");
    expect(card?.beforeTokens).toBeGreaterThan(card?.afterTokens ?? Number.POSITIVE_INFINITY);
    expect(store.getState().compactNotes.c1).toBeUndefined();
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

const user = (id: number, text = `m${id}`) => ({ id, role: "user" as const, text });
const reply = (id: number, text = `m${id}`) => ({ id, role: "assistant" as const, text });
const segment = (id: number, level: number, fromId: number, upto: number, text = "S") => ({
  id,
  level,
  fromId,
  upto,
  text,
});

describe("E26_C3 the segments and the messages after them are sent, read from the core", () => {
  it("labels each active segment with its range, oldest first", () => {
    const sent = withSegments(
      [segment(1, 1, 1, 40, "old"), segment(2, 0, 41, 60, "newer")],
      [user(59), reply(60), user(61)],
    );
    expect(sent.map((m) => m.id)).toEqual([-2, 61]);
    const text = sent[0]?.text ?? "";
    expect(text.indexOf("[messages 1–40]\nold")).toBeLessThan(
      text.indexOf("[messages 41–60]\nnewer"),
    );
  });

  it("sends what the core holds, not the messages on the screen", async () => {
    const { store, requests } = await setup({ compaction: { auto: false, ratio: 0.8 } });
    await store.getState().loadMessages("c1");
    const shown = store.getState().messagesByChat.c1 ?? [];
    store.setState({ messagesByChat: { c1: shown.slice(-2) } }); // only a window is loaded
    await store.getState().sendMessage("and now?");
    const sent = JSON.stringify(turns(requests)[0]?.outbound?.messages);
    expect(sent).toContain("short 5");
    expect(sent).toContain("dana@acme.example");
  });
});

describe("E26_C4 only the delta is summarized and the newest messages stay", () => {
  it("keeps at least two messages and never cuts a question from its answer", () => {
    const history = [user(1), reply(2), user(3), reply(4)];
    expect(splitDelta(history, 0)?.recent.map((m) => m.id)).toEqual([3, 4]);
    // the kept part would start with an answer: its question stays with it
    const odd = [user(1), reply(2), user(3), reply(4), reply(5)];
    expect(splitDelta(odd, 0)?.recent.map((m) => m.id)).toEqual([3, 4, 5]);
  });

  it("keeps by tokens: the newest messages up to the share stay word for word", () => {
    const big = "x".repeat(3_500); // about 1000 tokens
    const history = [user(1, big), reply(2, big), user(3, big), reply(4, big), user(5, "go")];
    const part = splitDelta(history, 2_100);
    expect(part?.recent.map((m) => m.id)).toEqual([3, 4, 5]);
    expect(part?.upto).toBe(2);
  });

  it("summarizes the new part with the last segment as context and a length cap", async () => {
    const { api, store, requests } = await setup();
    await store.getState().sendMessage("one");
    for (let i = 0; i < 4; i++) {
      await api.addMessage("c1", i % 2 === 0 ? "user" : "assistant", `second ${BIG}`);
    }
    await store.getState().sendMessage("two");
    expect(summaries(requests)).toHaveLength(2);
    const second = summaries(requests)[1]?.outbound?.messages ?? [];
    expect(second[0]?.content).toContain("For context only");
    expect(second[0]?.content).toContain("A summary.");
    expect(JSON.stringify(second)).not.toContain("dana@acme.example"); // the old delta is not sent again
    expect(second[second.length - 1]?.content).toMatch(/Keep it under about \d+ words/);
    const saved = await api.listSummaries("c1");
    expect(saved).toHaveLength(2);
    expect((saved[1]?.fromId ?? 0) > (saved[0]?.upto ?? 0)).toBe(true);
  });
});

describe("E26_C5 crowded levels are rolled up from the segment texts", () => {
  it("plans the oldest four of a level over four, or over a fifth of the budget", () => {
    const five = [1, 2, 3, 4, 5].map((i) => segment(i, 0, i * 10, i * 10 + 9));
    expect(rollUpPlan(five, 100_000).map((s) => s.id)).toEqual([1, 2, 3, 4]);
    expect(rollUpPlan(five.slice(0, MAX_PER_LEVEL), 100_000)).toEqual([]);
    const heavy = [
      segment(1, 0, 1, 9, "y".repeat(7_000)),
      segment(2, 0, 10, 19, "y".repeat(7_000)),
    ];
    expect(rollUpPlan(heavy, 10_000).map((s) => s.id)).toEqual([1, 2]);
    // the lowest level that is over goes first
    const mixed = [
      ...five.map((s) => ({ ...s, level: 1 })),
      ...five.map((s) => ({ ...s, id: s.id + 5, fromId: s.fromId + 100, upto: s.upto + 100 })),
    ];
    expect(rollUpPlan(mixed, 100_000).map((s) => s.level)).toEqual([0, 0, 0, 0]);
  });

  it("merges the oldest four segments one level up after five compactions", async () => {
    const { api, store, requests } = await setup({ compaction: { auto: false, ratio: 0.8 } });
    await store.getState().loadMessages("c1");
    for (let round = 0; round < 5; round++) {
      await store.getState().compactNow("c1");
      await api.addMessage("c1", "user", `q${round}`);
      await api.addMessage("c1", "assistant", `a${round}`);
    }
    const saved = await api.listSummaries("c1");
    expect(saved.map((s) => s.level)).toEqual([1, 0]);
    const merge = summaries(requests).find((r) =>
      r.outbound?.messages[r.outbound.messages.length - 1]?.content.startsWith("Merge"),
    );
    expect(JSON.stringify(merge?.outbound?.messages)).not.toContain("lorem ipsum");
    expect(segmentTokens(saved)).toBeLessThan(segmentCap(102_400) * 2);
  });
});

describe("E26_C6 no compaction right after one, and a failure sends the request as it was", () => {
  it("does not compact again on the next turns", async () => {
    const { store, requests } = await setup();
    await store.getState().sendMessage("one");
    await store.getState().sendMessage("two");
    await store.getState().sendMessage("three");
    expect(summaries(requests)).toHaveLength(1);
    expect(turns(requests)).toHaveLength(3);
  });

  it("keeps the new segment and shows the error when only the roll-up fails", async () => {
    const { api, store } = await setup({
      compaction: { auto: false, ratio: 0.8 },
      mergeFails: true,
    });
    await store.getState().loadMessages("c1");
    for (let round = 0; round < 5; round++) {
      await store.getState().compactNow("c1");
      await api.addMessage("c1", "user", `q${round}`);
      await api.addMessage("c1", "assistant", `a${round}`);
    }
    expect((await api.listSummaries("c1")).map((s) => s.level)).toEqual([0, 0, 0, 0, 0]);
    expect(store.getState().answerErrors.c1).toMatch(/summarized/);
    expect(store.getState().summariesByChat.c1).toHaveLength(5);
  });
});

describe("E26_C8 the words after /compact reach that run's request, masked", () => {
  it("reads the command and its instructions, and nothing else", () => {
    expect(compactCommand("/compact")).toBe("");
    expect(compactCommand("  /compact keep the code\nand the plan ")).toBe(
      "keep the code\nand the plan",
    );
    expect(compactCommand("/compactly")).toBeNull();
    expect(compactCommand("please /compact")).toBeNull();
  });

  it("adds the instructions to the summary request of this run only, masked", async () => {
    const { store, requests } = await setup({
      compaction: { auto: false, ratio: 0.8 },
      maskingEnabled: true,
    });
    await store.getState().loadMessages("c1");
    await store.getState().compactNow("c1", "keep what bob@acme.example decided");
    const asked = summaries(requests)[0]?.outbound?.messages ?? [];
    const last = asked[asked.length - 1]?.content ?? "";
    expect(last).toContain("The user asks: keep what");
    expect(last).not.toContain("bob@acme.example");
    await store.getState().compactNow("c1");
    const next = summaries(requests)[1]?.outbound?.messages ?? [];
    expect(JSON.stringify(next)).not.toContain("The user asks");
  });

  it("refuses while an answer streams, with a note", async () => {
    let release = () => undefined as void;
    const api = createMemoryChatApi({ chats: [chat("c1", "Busy", { model: "gpt-4" })] });
    const streamer: ReplyStreamer = {
      stream: (_request, _signal, onDelta) =>
        new Promise<void>((resolve) => {
          onDelta("…");
          release = resolve;
        }),
    };
    const store = createAppStore(api, streamer, {
      registry: new VaultRegistry(noStorage),
      maskingEnabled: false,
    });
    await store.getState().load();
    const sending = store.getState().sendMessage("hi", "c1");
    await new Promise((resolve) => setTimeout(resolve, 10));
    await store.getState().compactNow("c1");
    expect(store.getState().compactNotes.c1).toMatch(/Wait until the answer is done/);
    release();
    await sending;
    // the note stays until the next message is sent
    expect(store.getState().compactNotes.c1).toBeDefined();
    const next = store.getState().sendMessage("again", "c1");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(store.getState().compactNotes.c1).toBeUndefined();
    release();
    await next;
  });
});
