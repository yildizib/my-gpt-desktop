import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../helpers";

const workflow = readFileSync(`${repoRoot}/.github/workflows/release.yml`, "utf8");

describe("E11 release workflow", () => {
  it("E11_C6 runs when a release is published and can be started by hand for a tag", () => {
    expect(workflow).toMatch(/release:\s*\n\s*types: \[published\]/);
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toMatch(/tag:\s*\n\s*description:.*\n\s*required: true/);
  });

  it("E11_C7 builds for macOS (Apple silicon and Intel), Linux and Windows", () => {
    expect(workflow).toContain("aarch64-apple-darwin");
    expect(workflow).toContain("x86_64-apple-darwin");
    expect(workflow).toMatch(/os: ubuntu-/);
    expect(workflow).toMatch(/os: windows-/);
  });

  it("E11_C8 installs the Linux packages, builds the app and attaches it to the release", () => {
    expect(workflow).toContain("libwebkit2gtk-4.1-dev");
    expect(workflow).toContain("libdbus-1-dev");
    expect(workflow).toContain("pnpm install --frozen-lockfile");
    expect(workflow).toContain("tauri-apps/tauri-action");
    expect(workflow).toMatch(/tagName: \$\{\{ env\.RELEASE_TAG \}\}/);
  });

  it("E11_C9 asks only for the permission it needs and uses no other secret", () => {
    expect(workflow).toMatch(/permissions:\s*\n\s*contents: write/);
    const secrets = [...workflow.matchAll(/secrets\.([A-Z_]+)/g)].map((match) => match[1]);
    expect(new Set(secrets)).toEqual(new Set(["GITHUB_TOKEN"]));
  });
});
