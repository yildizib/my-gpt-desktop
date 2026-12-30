---
id: T04
epic: E24
title: Publish v0.2.7
status: created
issue: 164
branch: feature/164/release-v027
pr:
---
## Goal
v0.2.7 is built and published with E24.

## Acceptance criteria
- E24-C11: The version is 0.2.7 in package.json, tauri.conf.json, Cargo.toml and Cargo.lock, `docs/releases/v0.2.7.md` describes the release, and a gate test checks both.
- E24-C12 (manual): In the installed 0.2.7 the sidebar shows only connected providers, and the model and project boxes search and look right.

## Out of scope
- New features.

## Order note (2026-12-30)
E25 (long chats) also ships in v0.2.7, so this release runs after E25 is done.
