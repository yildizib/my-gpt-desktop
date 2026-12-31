import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E27_C12 the version is 0.2.8 everywhere and the release notes describe the release", () => {
  it("has the same version, 0.2.8 or later, in all four files", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    const lock = /name = "my-gpt-desktop"\nversion = "([^"]+)"/.exec(
      read("src-tauri/Cargo.lock"),
    )?.[1];
    expect([tauri, cargo, lock]).toEqual([pkg, pkg, pkg]);
    expect(pkg.localeCompare("0.2.8", "en", { numeric: true })).toBeGreaterThanOrEqual(0);
  });

  it("describes compaction, /compact, the token strip and the paged chat", () => {
    const notes = read("docs/releases/v0.2.8.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("compaction");
    expect(notes).toContain("/compact");
    expect(notes).toContain("tokens");
    expect(notes).toContain("older messages");
    expect(notes).toContain("## What to check on a real machine");
  });
});
