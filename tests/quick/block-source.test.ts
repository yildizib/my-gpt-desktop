import { describe, expect, it } from "vitest";
import { blockClosed, splitBlocks } from "../../src/features/chat/rich/block-source";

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

describe("E27_C15 a long answer is parsed in parts that never change once finished", () => {
  it("splits at blank lines and the parts join back to the text", () => {
    const text = "# Title\n\nOne paragraph.\n\nAnother one.";
    const parts = splitBlocks(text);
    expect(parts).toEqual(["# Title\n\n", "One paragraph.\n\n", "Another one."]);
    expect(parts.join("")).toBe(text);
  });

  it("keeps a code fence and a display formula with blank lines whole", () => {
    const fence = "```py\na = 1\n\nb = 2\n```";
    const formula = "$$\n\\begin{cases}\n\na\n\\end{cases}\n$$";
    expect(splitBlocks(`${fence}\n\nafter`)[0]).toBe(`${fence}\n\n`);
    expect(splitBlocks(`${formula}\n\nafter`)[0]).toBe(`${formula}\n\n`);
    // still open while it streams: no split inside
    expect(splitBlocks("```py\na = 1\n\nb = 2")).toHaveLength(1);
  });

  it("keeps an indented paragraph with its list item, and text with definitions whole", () => {
    expect(splitBlocks("1. item\n\n    more of it\n\nnext")).toEqual([
      "1. item\n\n    more of it\n\n",
      "next",
    ]);
    expect(
      splitBlocks("See [1] and a note[^a].\n\n[1]: https://example.com\n\n[^a]: the note"),
    ).toHaveLength(1);
  });

  it("a growing text keeps its finished parts the same", () => {
    const before = splitBlocks("One.\n\nTwo is still");
    const after = splitBlocks("One.\n\nTwo is still growing.\n\nThree");
    expect(after[0]).toBe(before[0]);
  });
});
