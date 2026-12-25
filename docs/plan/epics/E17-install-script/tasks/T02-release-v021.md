---
id: T02
epic: E17
title: Release v0.2.1
status: completed
issue: 123
branch: feature/123/release-0-2-1
pr: local (fast-forward into develop)
---
## Goal
Publish v0.2.1 so that `install.sh` is on `main`, then check the real install.

## Acceptance criteria
- E17-C4: The version is 0.2.1 in package.json, tauri.conf.json and Cargo.toml and the release notes list what is new.
- E17-C5 [manual]: The command in the README installs the latest release on a real Mac (and on Linux when available) and the app starts.

## Out of scope
- New features.
