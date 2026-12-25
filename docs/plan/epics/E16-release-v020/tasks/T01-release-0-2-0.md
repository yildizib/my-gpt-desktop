---
id: T01
epic: E16
title: Version, notes and release
status: completed
issue: 97
branch: feature/97/release-0-2-0
pr: local (fast-forward into develop)
---
## Goal
Prepare and publish v0.2.0.

## Acceptance criteria
- E16-C1: The version is 0.2.0 in package.json, tauri.conf.json and Cargo.toml and the release notes list what is new and what to check.
- E16-C2: The full QA of every epic E12 to E15 is GREEN on the release commit and the dependency scan is clean.
- E16-C3 [manual]: The GitHub release v0.2.0 has installers for macOS (Apple silicon and Intel), Linux and Windows (owner publishes).

## Out of scope
- Signing.
