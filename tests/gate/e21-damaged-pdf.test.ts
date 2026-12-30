import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../helpers";

// a synthetic file (a tiny PDF with damaged keys) that makes pdf-extract panic
const damaged = resolve(repoRoot, "tests/fixtures/damaged-panics.pdf");

function readWith(profileArgs: string[]) {
  return spawnSync(
    "cargo",
    [
      "run",
      "--quiet",
      "--manifest-path",
      "src-tauri/Cargo.toml",
      ...profileArgs,
      "--example",
      "read_pdf",
      "--",
      damaged,
    ],
    { cwd: repoRoot, encoding: "utf8", timeout: 20 * 60_000 },
  );
}

describe("E21 a PDF that makes the reader panic is refused and the program goes on", () => {
  it(
    "E21_C1 the debug build refuses the file with the reason",
    () => {
      const run = readWith([]);
      expect(run.status).toBe(0);
      expect(run.stdout).toContain("refused: this PDF is damaged and cannot be read");
    },
    20 * 60_000,
  );

  it(
    "E21_C2 the release build gives the same message and goes on",
    () => {
      const run = readWith(["--release"]);
      expect(run.stdout).toContain("refused: this PDF is damaged and cannot be read");
      expect(run.stdout).toContain("the program goes on");
      expect(run.status).toBe(0);
    },
    20 * 60_000,
  );
});
