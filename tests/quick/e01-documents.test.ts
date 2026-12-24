import { describe, expect, it } from "vitest";
import { readRepoFile } from "../helpers";

describe("E01 project documents", () => {
  it("E01_C1 an accepted decision record names the application stack", () => {
    const adr = readRepoFile("docs/architecture/adr/0001-application-stack.md");
    expect(adr).toMatch(/- Status: accepted/);
    for (const term of [
      "Tauri v2",
      "React",
      "Vite",
      "TypeScript",
      "Zustand",
      "Tailwind",
      "shadcn/ui",
      "SQLite",
    ]) {
      expect(adr, `ADR 0001 must name ${term}`).toContain(term);
    }
  });

  it("E01_C8 the coding standards are a draft or agreed and cover Rust and TypeScript", () => {
    const standards = readRepoFile("docs/coding-standards.md");
    expect(standards).toMatch(
      /^Status: (draft from ADR \d{4} \(\d{4}-\d{2}-\d{2}\)|agreed \(\d{4}-\d{2}-\d{2}\))$/m,
    );
    expect(standards).toContain("Rust");
    expect(standards).toContain("TypeScript");
  });
});
