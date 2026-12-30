import { execFileSync, spawnSync } from "node:child_process";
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

describe.runIf(process.platform === "darwin")(
  "E21_C7 a secret saved by keyring 3 still works",
  () => {
    it("reads, replaces and removes an entry written the way keyring 3 wrote it", () => {
      const account = `e21-c7-gate-${process.pid}`;
      const secret = "written-before-the-update";
      execFileSync("security", [
        "add-generic-password",
        "-s",
        "app.mygpt.desktop",
        "-a",
        account,
        "-w",
        secret,
        "-A",
        "-U",
      ]);
      try {
        const run = spawnSync(
          "cargo",
          ["test", "--manifest-path", "src-tauri/Cargo.toml", "--lib", "--", "--ignored", "E21_C7"],
          {
            env: { ...process.env, E21_C7_ACCOUNT: account, E21_C7_SECRET: secret },
            encoding: "utf8",
          },
        );
        expect(run.stdout + run.stderr).toContain("1 passed");
        expect(run.status).toBe(0);
      } finally {
        spawnSync("security", [
          "delete-generic-password",
          "-s",
          "app.mygpt.desktop",
          "-a",
          account,
        ]);
      }
    }, 600000);
  },
);
