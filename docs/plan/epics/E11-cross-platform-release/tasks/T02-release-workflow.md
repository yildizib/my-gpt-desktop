---
id: T02
epic: E11
title: Release workflow
status: completed
issue: 71
branch: feature/71/release-workflow
pr: local (fast-forward into develop)
---
## Goal
Publishing a release on GitHub builds the app on macOS, Linux and Windows and attaches the installers to that release.

## Acceptance criteria
- E11-C6: `.github/workflows/release.yml` runs when a release is published and can also be started by hand for a tag.
- E11-C7: The build matrix covers macOS (Apple silicon and Intel), Ubuntu and Windows.
- E11-C8: Each job installs the system packages it needs, builds the frontend and the Tauri app, and uploads the installers to the release that triggered it.
- E11-C9: The workflow gets only the permission it needs (`contents: write`) and uses no secret other than the built-in `GITHUB_TOKEN`.
- E11-C10 [manual]: A test release on GitHub produces installers for all three systems (owner publishes it).

## Out of scope
- Signing, notarisation, auto-update.
