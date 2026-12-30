import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E21_C9 the version is 0.2.5 or later everywhere and the release notes describe the release", () => {
  it("has one version, 0.2.5 or later, in package.json, tauri.conf.json and Cargo.toml", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    expect([tauri, cargo]).toEqual([pkg, pkg]);
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.localeCompare("0.2.5", "en", { numeric: true })).toBeGreaterThanOrEqual(0);
  });

  it("describes parallel chats, the connection settings, the crash fix and the updates", () => {
    const notes = read("docs/releases/v0.2.5.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("several chats at the same time");
    expect(notes).toContain("Connections");
    expect(notes).toContain("Ollama");
    expect(notes).toContain("damaged PDF");
    expect(notes).toContain("keyring 4");
    expect(notes).toContain("## What to check on a real machine");
  });
});
