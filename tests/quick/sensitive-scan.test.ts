import { describe, expect, it } from "vitest";
import type { LocalModelMasking } from "../../src/lifecycle/local-masker";
import { DEFAULT_RULES } from "../../src/lifecycle/masking-rules";
import { scanText } from "../../src/lifecycle/sensitive-scan";

const base = { maskingEnabled: true, rules: DEFAULT_RULES };

function local(answers: (string | null | Error)[]): LocalModelMasking & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    skill: "",
    ask: async (prompt) => {
      calls.push(prompt);
      const next = answers[Math.min(calls.length - 1, answers.length - 1)];
      if (next instanceof Error) throw next;
      return next ?? null;
    },
  };
}

describe("E14_C1 the rules scan the whole text", () => {
  it("reports findings by kind with a count and the places", async () => {
    const text = "mail dana@acme.example and ops@acme.example, host 10.0.0.7";
    const result = await scanText(text, base);
    expect(result.byKind).toEqual([
      { kind: "EMAIL", count: 2 },
      { kind: "IP", count: 1 },
    ]);
    const first = result.findings[0];
    expect(text.slice(first?.start, first?.end)).toBe("dana@acme.example");
    expect(result.cancelled).toBe(false);
  });
});

describe("E14_C2 the local model adds its findings part by part", () => {
  it("adds the model's findings with their places and skips a part that fails", async () => {
    const text = `${"a".repeat(5)} Dana Reyes ${"b".repeat(30)}`;
    const model = local(['[{"text":"Dana Reyes","kind":"NAME"}]', new Error("boom")]);
    const result = await scanText(text, { ...base, local: model, partChars: 30 });
    const name = result.findings.find((finding) => finding.kind === "NAME");
    expect(text.slice(name?.start, name?.end)).toBe("Dana Reyes");
    expect(result.skippedParts).toBe(1);
    expect(model.calls.length).toBeGreaterThan(1);
  });

  it("still finishes with the rules alone when no model is available", async () => {
    const result = await scanText("host 10.0.0.7", { ...base, local: null });
    expect(result.byKind).toEqual([{ kind: "IP", count: 1 }]);
    expect(result.skippedParts).toBe(0);
  });
});

describe("E14_C3 a long scan shows progress and can be cancelled", () => {
  it("reports progress after each part and stops when cancelled, keeping what was found", async () => {
    const controller = new AbortController();
    const progress: [number, number][] = [];
    const model = local(["[]"]);
    const result = await scanText("x".repeat(100), {
      ...base,
      local: model,
      partChars: 25,
      signal: controller.signal,
      onProgress: (done, total) => {
        progress.push([done, total]);
        if (done === 2) controller.abort();
      },
    });
    expect(progress[0]).toEqual([0, 4]);
    expect(progress[progress.length - 1]).toEqual([2, 4]);
    expect(result.cancelled).toBe(true);
    expect(model.calls).toHaveLength(2);
  });
});

describe("E14_C4 the scan runs only while masking is on", () => {
  it("reads nothing and asks nothing with masking off", async () => {
    const model = local(["[]"]);
    const result = await scanText("mail dana@acme.example", {
      ...base,
      maskingEnabled: false,
      local: model,
    });
    expect(result.findings).toEqual([]);
    expect(model.calls).toHaveLength(0);
  });
});
