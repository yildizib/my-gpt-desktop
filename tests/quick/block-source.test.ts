import { describe, expect, it } from "vitest";
import { blockClosed } from "../../src/features/chat/rich/block-source";

describe("E27_C13 a streamed block is complete once its end has arrived", () => {
  it("a fence is complete only with its closing line", () => {
    expect(blockClosed("```math\n\\frac{a}{b}\n```")).toBe(true);
    expect(blockClosed("```math\n\\frac{a}{b}\n```\n")).toBe(true);
    expect(blockClosed("~~~~mermaid\ngraph TD\n~~~~")).toBe(true);
    expect(blockClosed("```math")).toBe(false);
    expect(blockClosed("```math\n\\frac{a}{b}")).toBe(false);
    expect(blockClosed("```math\n\\frac{a}{b}\n``")).toBe(false);
    expect(blockClosed("````md\n```\n")).toBe(false);
    expect(blockClosed("```html\n<b>x</b>\n~~~")).toBe(false);
  });

  it("a display formula is complete with its closing $$", () => {
    expect(blockClosed("$$\n\\frac{a}{b}\n$$")).toBe(true);
    expect(blockClosed("$$")).toBe(false);
    expect(blockClosed("$$\n\\frac{a")).toBe(false);
  });
});
