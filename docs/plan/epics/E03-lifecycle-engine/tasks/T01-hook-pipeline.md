---
id: T01
epic: E03
title: Hook pipeline
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Run plugin hooks at each lifecycle stage with transform, gate and observe semantics.

## Acceptance criteria
- E03-C1: Hooks registered for a stage run in `priority` order.
- E03-C2: The output of one transform hook is the input of the next.
- E03-C3: A gate hook that denies stops the turn and nothing is sent to the provider.
- E03-C4: A `critical` hook that throws or times out blocks the request (fail-closed).
- E03-C5: A non-critical hook that throws is skipped and the error is logged.
- E03-C6: An observe hook receives the data read-only and cannot change it.

## Out of scope
- Loading plugins from disk and Worker isolation (E05); hooks are registered from test code here.

## Notes
Reference: `docs/architecture/chat-lifecycle.md`.
