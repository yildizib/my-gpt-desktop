import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E17_C4 the version is the same everywhere and the release notes say what is new", () => {
  it("has one version in package.json, tauri.conf.json and Cargo.toml", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect([tauri, cargo]).toEqual([pkg, pkg]);
  });

  it("lists what is new and what to check in the release notes", () => {
    const notes = read("docs/releases/v0.2.1.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("## What to check on a real machine");
    expect(notes).toContain("install.sh");
  });
});
