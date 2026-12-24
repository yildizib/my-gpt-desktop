import { describe, expect, it } from "vitest";
import { readRepoFile } from "../helpers";

const adr = () => readRepoFile("docs/architecture/adr/0004-oauth-feasibility.md");

function section(text: string, heading: string): string {
  const start = text.indexOf(heading);
  expect(start, `ADR 0004 must have the section "${heading}"`).toBeGreaterThan(-1);
  const next = text.indexOf("\n## ", start + heading.length);
  return text.slice(start, next === -1 ? undefined : next);
}

describe("E04 research record", () => {
  it("E04_C1 the record states the OpenAI findings with source links and the date checked", () => {
    const findings = section(adr(), "## Findings: OpenAI");
    expect(findings).toMatch(/https:\/\/developers\.openai\.com\//);
    expect(adr()).toMatch(/^- Date: \d{4}-\d{2}-\d{2}/m);
  });

  it("E04_C2 the record states the Claude findings with source links and the date checked", () => {
    const findings = section(adr(), "## Findings: Claude");
    expect(findings).toMatch(/https:\/\/code\.claude\.com\//);
    expect(adr()).toMatch(/^- Date: \d{4}-\d{2}-\d{2}/m);
  });

  it("E04_C3 the record ends with a go or no-go and the consequences for the plan", () => {
    const text = adr();
    const decision = section(text, "## Decision");
    expect(decision).toMatch(/go\b/);
    expect(decision).toMatch(/no-go/);
    expect(text).toContain("## Consequences");
    expect(text).toMatch(/- Status: accepted/);
  });
});
