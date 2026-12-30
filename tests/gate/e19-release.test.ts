import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E19_C2 the version is the same everywhere and the release notes describe the crash fix", () => {
  it("has one version, 0.2.3 or later, in package.json, tauri.conf.json and Cargo.toml", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    expect([tauri, cargo]).toEqual([pkg, pkg]);
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.localeCompare("0.2.3", "en", { numeric: true })).toBeGreaterThanOrEqual(0);
  });

  it("describes the crash and what to check in the release notes", () => {
    const notes = read("docs/releases/v0.2.3.md");
    expect(notes).toContain("## What is fixed");
    expect(notes).toContain("The app closed during a web search");
    expect(notes).toContain("## What to check on a real machine");
  });
});
