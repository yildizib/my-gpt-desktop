import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot, run } from "../helpers";

describe("E01 quality gates", () => {
  it("E01_C5 quick.sh runs lint, format, tests and clippy and exits with code 0", () => {
    const result = run("bash", [".devflow/scripts/quick.sh"]);
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }, 600_000);

  it("E01_C6 the lint step fails when a deliberate lint error is introduced", () => {
    const result = run("pnpm", ["exec", "biome", "lint", "--stdin-file-path=probe.ts"], {
      input: "debugger;\n",
    });
    expect(result.status, "biome must reject a debugger statement").not.toBe(0);
  }, 60_000);

  it("E01_C7 frontend and Rust tests write JUnit XML to the configured folder", () => {
    const files = readdirSync(resolve(repoRoot, "docs/logs/junit"));
    expect(files).toContain("vitest-quick.xml");
    expect(files).toContain("nextest.xml");
  });
});
