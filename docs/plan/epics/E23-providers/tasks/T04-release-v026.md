---
id: T04
epic: E23
title: Publish v0.2.6
status: in_progress
issue: 157
branch: feature/157/release-v026
pr:
---
## Goal
v0.2.6 is built and published with E22 and E23.

## Acceptance criteria
- E23-C12: Version 0.2.6 in `package.json`, `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`, with `docs/releases/v0.2.6.md`, and a gate test.
- E23-C13 [manual]: In the installed 0.2.6: create the vault, add and test providers, close and reopen (one password), lock the screen (vault locked), update to a newer build (macOS does not ask).

## Out of scope
- Anything not in E22 or E23 (if E23 is not ready, the owner decides on a v0.2.6 with E22 only).
