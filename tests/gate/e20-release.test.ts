import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E20_C21 the version is the same everywhere and the release notes describe the settings screens", () => {
  it("has one version, 0.2.4 or later, in package.json, tauri.conf.json and Cargo.toml", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    expect([tauri, cargo]).toEqual([pkg, pkg]);
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.localeCompare("0.2.4", "en", { numeric: true })).toBeGreaterThanOrEqual(0);
  });

  it("describes the four screens and what to check in the release notes", () => {
    const notes = read("docs/releases/v0.2.4.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("SSH hosts");
    expect(notes).toContain("MCP servers");
    expect(notes).toContain("Masking rules");
    expect(notes).toContain("Add tag");
    expect(notes).toContain("More default masking rules");
    expect(notes).toContain("## What to check on a real machine");
  });
});
