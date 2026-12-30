import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("E21_C6 no advisory is ignored and zbus is patched", () => {
  it("has no ignored advisory in audit.toml", () => {
    const active = read("src-tauri/.cargo/audit.toml")
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    expect(active).not.toMatch(/RUSTSEC-/);
  });

  it("has no zbus below 5.19.2 in Cargo.lock", () => {
    const lock = read("src-tauri/Cargo.lock");
    const versions = [...lock.matchAll(/name = "zbus"\nversion = "([^"]+)"/g)].map((m) => m[1]);
    for (const version of versions) {
      const [a, b, c] = version.split(".").map(Number);
      expect(a > 5 || (a === 5 && (b > 19 || (b === 19 && c >= 2)))).toBe(true);
    }
  });
});
