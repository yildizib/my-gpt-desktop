import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../helpers";

const cargo = readFileSync(`${repoRoot}/src-tauri/Cargo.toml`, "utf8");

describe("E11_C1 the secret store of each system", () => {
  it("chooses the keyring backend per target and has no backend for all systems", () => {
    const common = cargo.split("[target.")[0] ?? "";
    expect(common).not.toContain("keyring");
    expect(cargo).toMatch(/target_os = "macos".*\n.*keyring.*apple-native/);
    expect(cargo).toMatch(/target_os = "windows".*\n.*keyring.*windows-native/);
    expect(cargo).toMatch(/target_os = "linux".*\n.*keyring.*sync-secret-service/);
  });
});

describe("E11 documents", () => {
  const read = (path: string) => readFileSync(`${repoRoot}/${path}`, "utf8");

  it("E11_C11 the README describes the current product in both languages", () => {
    const readme = read("README.md");
    for (const word of ["macOS", "Linux", "Windows", "masked", "MCP", "SSH", "release.yml"]) {
      expect(readme).toContain(word);
    }
    expect(readme).toContain("## Türkçe");
    expect(readme).not.toMatch(/plugin/i);
    expect(readme).not.toContain("idea / planning");
  });

  it("E11_C12 the profile and lifecycle notes match the product", () => {
    const profile = read("docs/project-profile.md");
    expect(profile).toContain("https://github.com/yildizib/my-gpt-desktop");
    expect(profile).not.toContain("not set (no code yet)");
    expect(read("docs/architecture/chat-lifecycle.md")).not.toContain("plugin authors");
    expect(read("docs/coding-standards.md")).not.toContain("plugin SDK");
  });
});

describe("E11_C13 dependency scan", () => {
  it("is configured for npm and Rust and the old katex is overridden", () => {
    const conf = readFileSync(`${repoRoot}/.devflow/qa.conf`, "utf8");
    expect(conf).toMatch(/^DEPS_CMD=".*pnpm audit.*cargo audit/m);
    expect(readFileSync(`${repoRoot}/pnpm-workspace.yaml`, "utf8")).toContain("katex:");
  });
});
