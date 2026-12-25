import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCAL_MODEL,
  loadLocalModelSettings,
  saveLocalModelSettings,
} from "../../src/lib/local-model-settings";

function memoryStorage(initial?: string) {
  const values = new Map<string, string>(initial === undefined ? [] : [["localModel", initial]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe("E08_C9 the local model settings are saved and restored", () => {
  it("starts switched off at a local address", () => {
    expect(loadLocalModelSettings(memoryStorage())).toEqual(DEFAULT_LOCAL_MODEL);
    expect(DEFAULT_LOCAL_MODEL.enabled).toBe(false);
    expect(DEFAULT_LOCAL_MODEL.address).toContain("127.0.0.1");
  });

  it("restores what was saved", () => {
    const storage = memoryStorage();
    const chosen = {
      enabled: true,
      address: "http://localhost:11434",
      model: "qwen2.5:7b",
      allowRemote: false,
      allowCloud: false,
      skill: "Mask project names.",
    };
    saveLocalModelSettings(chosen, storage);
    expect(loadLocalModelSettings(storage)).toEqual(chosen);
  });

  it("falls back to the defaults when the saved value is damaged", () => {
    expect(loadLocalModelSettings(memoryStorage("{not json"))).toEqual(DEFAULT_LOCAL_MODEL);
    expect(loadLocalModelSettings(memoryStorage("42"))).toEqual(DEFAULT_LOCAL_MODEL);
  });

  it("E14_C17 cloud models are off by default and only a deliberate yes turns them on", () => {
    expect(DEFAULT_LOCAL_MODEL.allowCloud).toBe(false);
    expect(loadLocalModelSettings(memoryStorage("{}")).allowCloud).toBe(false);
    expect(loadLocalModelSettings(memoryStorage('{"allowCloud":"yes"}')).allowCloud).toBe(false);
    expect(loadLocalModelSettings(memoryStorage('{"allowCloud":true}')).allowCloud).toBe(true);
  });
});
