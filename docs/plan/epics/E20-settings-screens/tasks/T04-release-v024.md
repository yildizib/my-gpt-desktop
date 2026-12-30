---
id: T04
epic: E20
title: Release v0.2.4
status: completed
issue: 135
branch: feature/135/release-0-2-4
pr: 12
---
## Goal
Publish the clearer settings screens as v0.2.4.

## Acceptance criteria
- E20-C21: The version is 0.2.4 in package.json, tauri.conf.json and Cargo.toml and the release notes describe the new settings screens.
- E20-C22 [manual]: In the installed v0.2.4, the owner adds an SSH host, an MCP server, a masking rule and a tag, finds the screens understandable, and sees the entries saved with v0.2.3 unchanged.

## Out of scope
- Other features and fixes.

## Notes
Files: the version in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`; `docs/releases/v0.2.4.md`; `tests/gate/e20-release.test.ts`. `tests/gate/e19-release.test.ts` accepts 0.2.3 or later, as was done for E18; its check of the release notes stays.

Order: version and release notes go to `develop` from this branch; then `release/0.2.4` is created from `develop`, the full QA of E20 runs there, and only when it is green come the merge into `main`, the tag and the merge back into `develop`. Every push, pull request, merge and tag needs the owner's approval.
