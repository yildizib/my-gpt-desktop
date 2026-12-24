---
id: T02
epic: E05
title: Worker isolation and permissions
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Run each plugin in a Web Worker that can only use capabilities its manifest declared.

## Acceptance criteria
- E05-C5: A plugin without a network permission cannot make a network request.
- E05-C6: A plugin without a file permission cannot read a file.
- E05-C7: A permitted capability call goes through a permission-checked Rust command; a denied one returns an error to the plugin.
- E05-C8: A plugin crash does not crash the app and the plugin is marked failed.
- E05-C9: A crash of a `critical` plugin blocks the next request (fail-closed).

## Out of scope
- The UI to show permissions (T04).

## Notes
See ADR 0003.
