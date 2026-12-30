import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMPACTION,
  loadCompaction,
  saveCompaction,
} from "../../src/lifecycle/compaction-settings";
import { formatTokens } from "../../src/lifecycle/context-budget";

function memory(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set("compaction", initial);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("E25_C15 the context use is written short", () => {
  it("gives plain numbers, k and M", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(42_300)).toBe("42k");
    expect(formatTokens(200_000)).toBe("200k");
    expect(formatTokens(1_000_000)).toBe("1M");
    expect(formatTokens(1_500_000)).toBe("1.5M");
  });
});

describe("E25_C17 the compaction settings", () => {
  it("is on at 80 % by default", () => {
    expect(loadCompaction(memory())).toEqual({ auto: true, ratio: 0.8 });
    expect(DEFAULT_COMPACTION.auto).toBe(true);
  });

  it("keeps what was saved", () => {
    const storage = memory();
    saveCompaction(storage, { auto: false, ratio: 0.7 });
    expect(loadCompaction(storage)).toEqual({ auto: false, ratio: 0.7 });
  });

  it("keeps the threshold between 50 % and 95 %", () => {
    const storage = memory();
    saveCompaction(storage, { auto: true, ratio: 0.1 });
    expect(loadCompaction(storage).ratio).toBe(0.5);
    saveCompaction(storage, { auto: true, ratio: 2 });
    expect(loadCompaction(storage).ratio).toBe(0.95);
  });

  it("falls back to the defaults when the saved text is broken", () => {
    expect(loadCompaction(memory("{nope"))).toEqual(DEFAULT_COMPACTION);
    expect(loadCompaction(memory('{"auto":"yes","ratio":"high"}'))).toEqual(DEFAULT_COMPACTION);
  });
});
