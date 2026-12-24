---
id: T01
epic: E05
title: Manifest and loader
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Find plugins in `~/.app/plugins/<id>`, validate their manifest and keep their enabled state.

## Acceptance criteria
- E05-C1: A plugin folder with a valid manifest is loaded and listed.
- E05-C2: An invalid manifest is rejected with a readable reason.
- E05-C3: Two plugins with the same id are rejected.
- E05-C4: Enabling or disabling a plugin is kept after a restart.

## Out of scope
- Install from URL and a registry.

## Notes
See ADR 0003 for the manifest fields.
