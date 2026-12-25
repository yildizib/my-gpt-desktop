import { describe, expect, it } from "vitest";
import { isCloudModelName, offeredModels } from "../../src/lib/local-models";

const status = {
  models: ["gemma4:e2b", "gemma4:31b-cloud", "kimi-k3:cloud", "plain"],
  cloudModels: ["gemma4:31b-cloud", "kimi-k3:cloud", "plain"],
};

describe("E14_C16 which models are cloud models", () => {
  it("knows a cloud model by its name", () => {
    expect(isCloudModelName("gemma4:31b-cloud")).toBe(true);
    expect(isCloudModelName("Kimi:CLOUD")).toBe(true);
    expect(isCloudModelName("gemma4:e2b")).toBe(false);
    expect(isCloudModelName("cloudy:7b")).toBe(false);
  });
});

describe("E14_C17 cloud models are not offered unless they are allowed", () => {
  it("hides them by default, also one that the server reports under a plain name", () => {
    expect(offeredModels(status, false)).toEqual([{ name: "gemma4:e2b", cloud: false }]);
  });

  it("E14_C18 shows them marked as cloud once they are allowed", () => {
    const offered = offeredModels(status, true);
    expect(offered.map((model) => model.name)).toEqual(status.models);
    expect(offered.filter((model) => model.cloud).map((model) => model.name)).toEqual([
      "gemma4:31b-cloud",
      "kimi-k3:cloud",
      "plain",
    ]);
    expect(offered[0]?.cloud).toBe(false);
  });
});

describe("E14_C20 E14_C21 the masking helper never uses a cloud model unless allowed", () => {
  const storage = (settings: object) => ({
    getItem: () => JSON.stringify(settings),
    setItem: () => undefined,
  });
  const base = { enabled: true, model: "gemma4:31b-cloud", address: "http://127.0.0.1:11434" };

  it("E14_C20 falls back to the code filter (no helper) while cloud models are off", async () => {
    const { savedLocalModel } = await import("../../src/store/use-app-store");
    expect(savedLocalModel(storage({ ...base, allowCloud: false }))).toBeNull();
    expect(
      savedLocalModel(storage({ ...base, model: "gemma4:e2b", allowCloud: false })),
    ).not.toBeNull();
  });

  it("E14_C21 uses the cloud model only after it is allowed", async () => {
    const { savedLocalModel } = await import("../../src/store/use-app-store");
    expect(savedLocalModel(storage({ ...base, allowCloud: true }))).not.toBeNull();
  });
});
