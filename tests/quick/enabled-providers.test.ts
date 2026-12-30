import { describe, expect, it } from "vitest";
import { enabledProviders, isModelEnabled, providerOfModel } from "../../src/lib/enabled-providers";

describe("E23_C6 every provider is always offered", () => {
  it("has no switch that hides OpenAI, Gemini or Claude", () => {
    expect(enabledProviders()).toEqual(["openai", "gemini", "claude"]);
  });

  it("tells which provider a model belongs to", () => {
    expect(providerOfModel("gpt-5")).toBe("openai");
    expect(providerOfModel("gemini-3.8-flash")).toBe("gemini");
    expect(providerOfModel("claude-sonnet-5-5")).toBe("claude");
  });

  it("never hides a model", () => {
    expect(isModelEnabled("gemini-3.8-flash")).toBe(true);
    expect(isModelEnabled("ollama:llama3.2")).toBe(true);
  });
});
