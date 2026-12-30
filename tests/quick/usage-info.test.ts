import { describe, expect, it } from "vitest";
import type { ChatUsage } from "../../src/lib/chat-types";
import { usageInfo } from "../../src/lifecycle/usage-info";

const messages = [
  { id: 1, role: "user" as const, text: "a".repeat(350) },
  { id: 2, role: "assistant" as const, text: "b".repeat(350) },
  { id: 3, role: "user" as const, text: "c".repeat(35) },
];
const settings = { auto: true, ratio: 0.8 };
const reported: ChatUsage = {
  answers: { input: 900, output: 100 },
  compactions: { input: 0, output: 0 },
  last: { input: 60_000, output: 4_000 },
};

describe("E27_C6 the panel's figures", () => {
  it("takes the fill from the provider's report of the last request", () => {
    const info = usageInfo({ model: "gpt-4", segments: [], messages, usage: reported, settings });
    expect(info.fill).toBe(64_000);
    expect(info.fillEstimated).toBe(false);
    expect(info.limit).toBe(128_000);
    expect(info.share).toBe(0.5);
    expect(info.threshold).toBe(0.8);
    expect(info.thresholdTokens).toBe(102_400);
  });

  it("marks the fill as estimated when there is no report yet", () => {
    const info = usageInfo({ model: "gpt-4", segments: [], messages, usage: undefined, settings });
    expect(info.fillEstimated).toBe(true);
    expect(info.fill).toBe(info.nextRequest);
    expect(info.nextRequest).toBeGreaterThan(200);
  });

  it("estimates the next request from the segments and the messages after them", () => {
    const segments = [{ id: 1, level: 1, fromId: 0, upto: 2, text: "s".repeat(70) }];
    const info = usageInfo({ model: "gpt-4", segments, messages, usage: reported, settings });
    const whole = usageInfo({ model: "gpt-4", segments: [], messages, usage: reported, settings });
    expect(info.nextRequest).toBeLessThan(whole.nextRequest);
    expect(info.segments).toEqual([{ label: "Messages up to #2", level: 1, tokens: 20 }]);
    expect(info.segmentTokens).toBe(20);
  });
});
