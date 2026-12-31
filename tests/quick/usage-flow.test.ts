import { describe, expect, it, vi } from "vitest";
import type { ReplyStreamer, TokenUse } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const BIG = "lorem ipsum ".repeat(8_400); // four of these pass 80 % of a 128k-token model

interface Round {
  text?: string;
  call?: { id: string; name: string; arguments: string };
  usage?: TokenUse;
}

/** A streamer that answers the rounds in order and reports their use; a summary request gets its own use. */
function streamerOf(rounds: Round[], summaryUse?: TokenUse): ReplyStreamer {
  let next = 0;
  return {
    async stream(request, _signal, onDelta, onToolCall, onUsage) {
      if (request.outbound?.withoutTools) {
        onDelta("A summary.");
        if (summaryUse) onUsage?.(summaryUse);
        return;
      }
      const round = rounds[next++] ?? { text: "more" };
      if (round.text) onDelta(round.text);
      if (round.call) onToolCall?.(round.call);
      if (round.usage) onUsage?.(round.usage);
    },
  };
}

async function setup(rounds: Round[], options: { long?: boolean; summaryUse?: TokenUse } = {}) {
  const api = createMemoryChatApi({ chats: [chat("c1", "Chat", { model: "gpt-4" })] });
  if (options.long) {
    for (let i = 0; i < 10; i++) {
      await api.addMessage("c1", i % 2 === 0 ? "user" : "assistant", i < 4 ? BIG : `short ${i}`);
    }
  }
  const store = createAppStore(api, streamerOf(rounds, options.summaryUse), {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: false,
    runTool: async () => "ok",
    compaction: () => ({ auto: true, ratio: 0.8 }),
  });
  await store.getState().load();
  return { api, store };
}

const call = { id: "call_1", name: "ssh", arguments: "{}" };

describe("E27_C3 an answer's token use is saved with it and becomes the chat's last use", () => {
  it("sums the use over the tool rounds of one answer", async () => {
    const { api, store } = await setup([
      { call, usage: { input: 100, output: 10 } },
      { text: "done", usage: { input: 140, output: 25 } },
    ]);
    const sending = store.getState().sendMessage("check it");
    await vi.waitFor(() => expect(store.getState().pendingApproval).not.toBeNull());
    store.getState().answerApproval(true);
    await sending;

    const usage = await api.chatUsage("c1");
    expect(usage.answers).toEqual({ input: 240, output: 35 });
    expect(usage.last).toEqual({ input: 240, output: 35 });
    expect(store.getState().usageByChat.c1?.last).toEqual({ input: 240, output: 35 });
  });

  it("the newest answer is the last use, and an answer without a report saves none", async () => {
    const { api, store } = await setup([
      { text: "one", usage: { input: 50, output: 5 } },
      { text: "two", usage: { input: 70, output: 7 } },
      { text: "three" },
    ]);
    await store.getState().sendMessage("a");
    await store.getState().sendMessage("b");
    expect(store.getState().usageByChat.c1?.last).toEqual({ input: 70, output: 7 });
    await store.getState().sendMessage("c");

    const usage = await api.chatUsage("c1");
    expect(usage.answers).toEqual({ input: 120, output: 12 });
    expect(usage.last).toEqual({ input: 70, output: 7 });
    expect(usage.compactions).toEqual({ input: 0, output: 0 });
  });

  it("reads the chat's use when the chat is opened", async () => {
    const { api, store } = await setup([]);
    const answer = await api.addMessage("c1", "assistant", "old");
    await api.setMessageUsage("c1", answer.id, { input: 9, output: 3 });
    await store.getState().loadMessages("c1");
    expect(store.getState().usageByChat.c1?.answers).toEqual({ input: 9, output: 3 });
  });
});

describe("E27_C4 a compaction saves a record with its size change and summed use", () => {
  it("keeps the record after the newest message, on send and on /compact", async () => {
    const { api, store } = await setup([{ text: "The answer.", usage: { input: 30, output: 3 } }], {
      long: true,
      summaryUse: { input: 4_000, output: 200 },
    });
    await store.getState().sendMessage("and now?");

    const [record] = await api.listCompactions("c1", 0);
    const question = (await api.listMessages("c1")).find((m) => m.text === "and now?");
    expect(record?.afterId).toBe(question?.id);
    expect(record?.text).toBe("A summary.");
    expect(record?.usage).toEqual({ input: 4_000, output: 200 });
    expect(record?.beforeTokens).toBeGreaterThan(record?.afterTokens ?? Infinity);
    const usage = await api.chatUsage("c1");
    expect(usage.compactions).toEqual({ input: 4_000, output: 200 });
    // the compaction's use is not the answer's
    expect(usage.answers).toEqual({ input: 30, output: 3 });
    expect(store.getState().usageByChat.c1?.compactions).toEqual({ input: 4_000, output: 200 });
  });

  it("sums the use of the summary and the roll-up requests of one /compact", async () => {
    const { api, store } = await setup([], { long: true, summaryUse: { input: 10, output: 1 } });
    await store.getState().loadMessages("c1");
    for (let round = 0; round < 5; round++) {
      await store.getState().compactNow("c1");
      await api.addMessage("c1", "user", `q${round}`);
      await api.addMessage("c1", "assistant", `a${round}`);
    }
    const records = await api.listCompactions("c1", 0);
    expect(records).toHaveLength(5);
    // the fifth run summarized the delta and merged four segments: two requests
    expect(records[4]?.usage).toEqual({ input: 20, output: 2 });
    expect(records.slice(0, 4).map((item) => item.usage)).toEqual(
      Array(4).fill({ input: 10, output: 1 }),
    );
  });

  it("saves no record when nothing was summarized", async () => {
    const { api, store } = await setup([]);
    await api.addMessage("c1", "user", "hi");
    await store.getState().compactNow("c1");
    expect(await api.listCompactions("c1", 0)).toEqual([]);
  });
});
