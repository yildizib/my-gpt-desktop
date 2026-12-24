import { describe, expect, it } from "vitest";
import { enabledProviders, isModelEnabled } from "../../src/lib/enabled-providers";

const storing = (value: string | null) => ({ getItem: () => value });

describe("E07_C5 switching providers on and off", () => {
  it("offers only OpenAI by default", () => {
    expect(enabledProviders(storing(null))).toEqual(["openai"]);
    expect(enabledProviders(null)).toEqual(["openai"]);
  });

  it("brings Gemini and Claude back with one stored setting", () => {
    expect(enabledProviders(storing("openai,gemini,claude"))).toEqual([
      "openai",
      "gemini",
      "claude",
    ]);
  });

  it("falls back to OpenAI when the setting names nothing known", () => {
    expect(enabledProviders(storing("nonsense"))).toEqual(["openai"]);
  });

  it("hides the models of a provider that is off", () => {
    const enabled = enabledProviders(storing(null));
    expect(isModelEnabled("gpt-5", enabled)).toBe(true);
    expect(isModelEnabled("gemini-3.8-flash", enabled)).toBe(false);
    expect(isModelEnabled("claude-sonnet-5-5", enabled)).toBe(false);
  });
});
