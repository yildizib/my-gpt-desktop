import { describe, expect, it } from "vitest";
import { readImageText } from "../../src/lifecycle/image-check";

describe("E14_C14 readImageText", () => {
  it("returns the text the vision model read", async () => {
    const local = { ask: async () => null, skill: "", askAboutImage: async () => "hello" };
    expect(await readImageText("QUJD", local)).toBe("hello");
  });

  it("returns null without a vision model, on failure and on timeout", async () => {
    expect(await readImageText("QUJD", null)).toBeNull();
    const failing = {
      ask: async () => null,
      skill: "",
      askAboutImage: async () => {
        throw new Error("boom");
      },
    };
    expect(await readImageText("QUJD", failing)).toBeNull();
    const slow = {
      ask: async () => null,
      skill: "",
      timeoutMs: 20,
      askAboutImage: () => new Promise<string>((r) => setTimeout(() => r("late"), 300)),
    };
    expect(await readImageText("QUJD", slow)).toBeNull();
  });
});
