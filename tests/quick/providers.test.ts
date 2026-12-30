import { describe, expect, it } from "vitest";
import { ALL_PROVIDERS, groupModels, providerOfModel } from "../../src/lib/providers";

describe("E23_C9 models are grouped by provider", () => {
  it("tells which provider a model belongs to", () => {
    expect(providerOfModel("gpt-5")).toBe("openai");
    expect(providerOfModel("gemini-3.8-flash")).toBe("gemini");
    expect(providerOfModel("claude-sonnet-5-5")).toBe("claude");
    expect(ALL_PROVIDERS).toEqual(["openai", "gemini", "claude"]);
  });

  it("orders the groups OpenAI, Gemini, Claude, Ollama", () => {
    const groups = groupModels([
      { id: "ollama:llama3.2", name: "llama3.2 (local)" },
      { id: "claude-sonnet-5-5", name: "Claude Sonnet" },
      { id: "gpt-5", name: "GPT-5" },
      { id: "gemini-3.8-flash", name: "Gemini Flash" },
    ]);
    expect(groups.map((group) => group.label)).toEqual(["OpenAI", "Gemini", "Claude", "Ollama"]);
    expect(groups[3]?.models.map((model) => model.id)).toEqual(["ollama:llama3.2"]);
  });

  it("E23_C10 leaves out a provider that has no model", () => {
    const groups = groupModels([{ id: "gpt-5", name: "GPT-5" }]);
    expect(groups.map((group) => group.id)).toEqual(["openai"]);
  });
});
