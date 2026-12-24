import { describe, expect, it } from "vitest";
import { repoRoot, run } from "../helpers";

describe("E01 build", () => {
  it("E01_C2 the frontend builds with one command and exits with code 0", () => {
    const result = run("pnpm", ["build"]);
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }, 180_000);

  it("E01_C3 the Rust core compiles with cargo check and exits with code 0", () => {
    const result = run("cargo", ["check"], { cwd: `${repoRoot}/src-tauri` });
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }, 600_000);
});
