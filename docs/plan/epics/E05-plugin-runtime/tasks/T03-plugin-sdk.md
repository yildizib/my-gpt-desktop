---
id: T03
epic: E05
title: Plugin SDK
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A framework-independent package with `definePlugin` and typed hooks.

## Acceptance criteria
- E05-C10: A plugin written with `definePlugin` and typed hooks compiles under strict TypeScript.
- E05-C11: An example plugin builds into a loadable bundle.
- E05-C12: The SDK package has no UI framework dependency.

## Out of scope
- Publishing to a registry.

## Notes
Hook types follow `docs/architecture/chat-lifecycle.md`.
