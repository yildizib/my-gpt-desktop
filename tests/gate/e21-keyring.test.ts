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
    it("E21_C25 reads, replaces and removes an entry without a click for a freshly built program", () => {
      // Build first and find the test program, so that the entry can name exactly that program as
      // allowed. Without this macOS asks a person to click Allow for every freshly built program,
      // and an unattended run waits for a click that never comes.
      const build = spawnSync(
        "cargo",
        [
          "test",
          "--manifest-path",
          "src-tauri/Cargo.toml",
          "--lib",
          "--no-run",
          "--message-format=json",
        ],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
      );
      expect(build.status).toBe(0);
      const exe = build.stdout
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line))
        .find(
          (m) =>
            m.reason === "compiler-artifact" &&
            m.target?.name === "my_gpt_desktop_lib" &&
            m.profile?.test &&
            m.executable,
        )?.executable;
      expect(exe).toBeTruthy();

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
        "-T",
        exe,
        "-U",
      ]);
      try {
        const run = spawnSync(exe, ["--ignored", "E21_C7"], {
          env: { ...process.env, E21_C7_ACCOUNT: account, E21_C7_SECRET: secret },
          encoding: "utf8",
          timeout: 120000,
        });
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
    }, 900000);
  },
);
