import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E16_C1 the version is the same everywhere and the release notes say what is new", () => {
  it("has one version in package.json, tauri.conf.json and Cargo.toml", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect([tauri, cargo]).toEqual([pkg, pkg]);
  });

  it("lists what is new and what to check in the release notes", () => {
    const notes = read("docs/releases/v0.2.0.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("## What to check on a real machine");
    for (const word of ["Folders and tags", "Documents", "Export"]) expect(notes).toContain(word);
  });
});

describe("E16_C2 every epic E12 to E15 has all criteria green", () => {
  const dirs = {
    E12: "E12-organization",
    E13: "E13-attachments",
    E14: "E14-sensitive-check",
    E15: "E15-export",
  };
  for (const [epic, dir] of Object.entries(dirs)) {
    it(`${epic} evidence has only GREEN criteria`, () => {
      const evidence = JSON.parse(read(`docs/plan/epics/${dir}/evidence.json`));
      const results = Object.values(evidence.criteria as Record<string, { result: string }>).map(
        (criterion) => criterion.result,
      );
      expect(results.length).toBeGreaterThan(0);
      expect(results.filter((result) => result !== "GREEN")).toEqual([]);
    });
  }
});
