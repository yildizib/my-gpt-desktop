import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const atLeast = (have: string, want: string) => {
  const a = have.split(".").map(Number);
  const b = want.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
};

const lockedVersion = (lock: string, name: string) =>
  new RegExp(`name = "${name}"\\nversion = "([^"]+)"`).exec(lock)?.[1] ?? "0.0.0";

describe("E21_C4 the compatible Rust and npm updates are in", () => {
  it("holds tao, wry and ureq at or above the named versions in Cargo.lock", () => {
    const lock = read("src-tauri/Cargo.lock");
    expect(atLeast(lockedVersion(lock, "tao"), "0.38.1")).toBe(true);
    expect(atLeast(lockedVersion(lock, "wry"), "0.58.3")).toBe(true);
    expect(atLeast(lockedVersion(lock, "ureq"), "3.6.1")).toBe(true);
  });

  it("asks for vite 8.4.6 and katex 0.19.4 or newer in package.json", () => {
    const pkg = JSON.parse(read("package.json"));
    const floor = (v: string) => v.replace(/^[\^~]/, "");
    expect(atLeast(floor(pkg.devDependencies.vite), "8.4.6")).toBe(true);
    expect(atLeast(floor(pkg.dependencies.katex), "0.19.4")).toBe(true);
  });
});
