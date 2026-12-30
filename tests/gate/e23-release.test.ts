import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E23_C12 the version is 0.2.6 everywhere and the release notes describe the release", () => {
  it("has the same version, 0.2.6 or later, in all four files", () => {
    const pkg = JSON.parse(read("package.json")).version;
    const tauri = JSON.parse(read("src-tauri/tauri.conf.json")).version;
    const cargo = /^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
    const lock = /name = "my-gpt-desktop"\nversion = "([^"]+)"/.exec(
      read("src-tauri/Cargo.lock"),
    )?.[1];
    expect([tauri, cargo, lock]).toEqual([pkg, pkg, pkg]);
    expect(pkg.localeCompare("0.2.6", "en", { numeric: true })).toBeGreaterThanOrEqual(0);
  });

  it("describes the vault, the Providers tab, the masking model and the grouped picker", () => {
    const notes = read("docs/releases/v0.2.6.md");
    expect(notes).toContain("## What is new");
    expect(notes).toContain("vault");
    expect(notes).toContain("Providers");
    expect(notes).toContain("Masking tab");
    expect(notes).toContain("grouped");
    expect(notes).toContain("## What to check on a real machine");
  });
});
