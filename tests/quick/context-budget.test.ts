import { describe, expect, it } from "vitest";
import {
  contextLimit,
  contextUse,
  DEFAULT_CONTEXT_LIMIT,
  estimateRequestTokens,
  estimateTokens,
} from "../../src/lifecycle/context-budget";

describe("E25_C8 token estimate", () => {
  it("is zero for no text and grows with the length", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("a".repeat(35))).toBe(10);
    expect(estimateTokens("a".repeat(36))).toBe(11);
  });

  it("counts every message with its framing, tool calls and images", () => {
    const messages = [
      { role: "user", content: "a".repeat(35) },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "1", name: "web_search", arguments: "b".repeat(70) }],
      },
    ];
    // 4 + 10, then 4 + 0 + ceil(10 / 3.5) = 3 + 20
    expect(estimateRequestTokens(messages)).toBe(14 + 4 + 3 + 20);
    expect(estimateRequestTokens(messages, 2)).toBe(14 + 4 + 3 + 20 + 3000);
  });
});

describe("E25_C9 context limits", () => {
  it("knows the built-in models by their id", () => {
    expect(contextLimit("gpt-5-mini")).toBe(400_000);
    expect(contextLimit("claude-sonnet-5-5")).toBe(200_000);
    expect(contextLimit("gemini-3.8-flash")).toBe(1_000_000);
  });

  it("gives a local model a small window and an unknown model a safe default", () => {
    expect(contextLimit("ollama:llama3.2:3b")).toBe(4_096);
    expect(contextLimit("some-new-model")).toBe(DEFAULT_CONTEXT_LIMIT);
  });
});

describe("E25_C10 the request that is too big is reported before it is sent", () => {
  const long = (chars: number) => [{ role: "user", content: "a".repeat(chars) }];

  it("needs no compaction under 80 % of the limit", () => {
    // 4096 * 0.8 = 3276.8 tokens, about 11 468 characters
    expect(contextUse(long(10_000), "ollama:llama3.2:3b").needsCompaction).toBe(false);
  });

  it("needs compaction over 80 % and reports the numbers", () => {
    const use = contextUse(long(12_000), "ollama:llama3.2:3b");
    expect(use.needsCompaction).toBe(true);
    expect(use.limit).toBe(4_096);
    expect(use.tokens).toBeGreaterThan(3_277);
  });
});
