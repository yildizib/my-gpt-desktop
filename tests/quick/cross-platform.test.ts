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
