---
id: T04
epic: E21
title: Release v0.2.5
status: created
issue: 142
branch: feature/142/release-0-2-5
pr:
---
## Goal
Publish parallel chats, the new connection settings, the crash fix and the updates as v0.2.5.

## Acceptance criteria
- E21-C9: The version is 0.2.5 in package.json, tauri.conf.json and Cargo.toml, and the release notes describe parallel chats, the new connection settings, the crash fix and the updates.
- E21-C10 [manual]: In the installed v0.2.5, attaching a damaged PDF shows a message and the app stays open.

## Out of scope
- Other features and fixes.

## Notes
Same order as v0.2.4: version and notes to `develop`, `release/0.2.5`, full QA of E21, merge into `main`, tag, merge back. `tests/gate/e20-release.test.ts` accepts 0.2.4 or later. Every push, pull request, merge and tag needs the owner's approval.
