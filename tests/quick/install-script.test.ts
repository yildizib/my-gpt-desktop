import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "install.sh");
const BASE = "https://github.com/yildizib/my-gpt-desktop/releases/download/v9.9.9";
const ASSETS = [
  "my-gpt-desktop_9.9.9_aarch64.dmg",
  "my-gpt-desktop_9.9.9_x64.dmg",
  "my-gpt-desktop_9.9.9_amd64.AppImage",
  "my-gpt-desktop_9.9.9_amd64.deb",
  "my-gpt-desktop_9.9.9_x64-setup.exe",
];

const tmp = mkdtempSync(join(tmpdir(), "install-script-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function releaseJson(assets: string[]): string {
  const items = assets.map((name) => `{"browser_download_url": "${BASE}/${name}"}`);
  return `{"assets": [${items.join(", ")}]}`;
}

/** Runs the script with a fake `uname` and a fake `curl` that answers the release API. */
function run(os: string, arch: string, assets: string[]) {
  const bin = mkdtempSync(join(tmp, "bin-"));
  writeFileSync(join(bin, "api.json"), releaseJson(assets));
  const uname = `#!/bin/sh\nif [ "$1" = "-s" ]; then echo ${os}; else echo ${arch}; fi\n`;
  const curl = `#!/bin/sh\ncat "${join(bin, "api.json")}"\n`;
  for (const [name, body] of [
    ["uname", uname],
    ["curl", curl],
  ]) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  return spawnSync("/bin/sh", [SCRIPT], {
    encoding: "utf8",
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, MYGPT_DRY_RUN: "1" },
  });
}

describe("install.sh", () => {
  it.each([
    ["Darwin", "arm64", "aarch64.dmg"],
    ["Darwin", "x86_64", "x64.dmg"],
    ["Linux", "x86_64", "amd64.AppImage"],
  ])("E17_C1 a dry run on %s %s prints the matching file", (os, arch, suffix) => {
    const result = run(os, arch, ASSETS);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`${BASE}/my-gpt-desktop_9.9.9_${suffix}`);
  });

  it.each([
    ["Linux", "aarch64"],
    ["FreeBSD", "x86_64"],
  ])("E17_C2 %s %s is refused with a clear message", (os, arch) => {
    const result = run(os, arch, ASSETS);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("no build for");
  });

  it("E17_C2 a release without a matching file stops with a message", () => {
    const result = run("Linux", "x86_64", ["my-gpt-desktop_9.9.9_x64-setup.exe"]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("could not find a matching file");
  });

  it("E17_C3 passes shellcheck", () => {
    const result = spawnSync("shellcheck", [SCRIPT], { encoding: "utf8" });
    expect(result.error, "shellcheck must be installed (brew install shellcheck)").toBeUndefined();
    expect(result.stdout + result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("E17_C3 the README shows the install command", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    expect(readme).toContain(
      "curl -fsSL https://raw.githubusercontent.com/yildizib/my-gpt-desktop/main/install.sh | sh",
    );
  });
});
