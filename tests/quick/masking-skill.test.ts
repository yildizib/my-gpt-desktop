import { describe, expect, it } from "vitest";
import {
  buildMaskingPrompt,
  DEFAULT_MASKING_SKILL,
  effectiveSkill,
} from "../../src/lifecycle/masking-skill";

describe("E08_C23 the prompt for the local model", () => {
  it("contains the skill and the message and names the answer format", () => {
    const prompt = buildMaskingPrompt("Mask every customer name.", "Call Dana at Initech.");
    expect(prompt).toContain("Mask every customer name.");
    expect(prompt).toContain("Call Dana at Initech.");
    expect(prompt).toContain("JSON array");
    expect(prompt).toContain("exactly");
  });
});

describe("E08_C24 an empty skill uses the default", () => {
  it("never asks the model without instructions", () => {
    for (const empty of ["", "   \n "]) {
      expect(effectiveSkill(empty)).toBe(DEFAULT_MASKING_SKILL);
      expect(buildMaskingPrompt(empty, "x")).toContain(DEFAULT_MASKING_SKILL);
    }
  });
});

describe("E09_C24 the default skill finds swear words", () => {
  it("names them as a category marked censor", () => {
    expect(DEFAULT_MASKING_SKILL).toContain("KÜFÜR VE HAKARET");
    expect(DEFAULT_MASKING_SKILL).toContain('"censor"');
    expect(buildMaskingPrompt("", "x")).toContain("CENSOR");
  });
});
