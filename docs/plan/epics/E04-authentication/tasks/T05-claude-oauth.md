---
id: T05
epic: E04
title: Claude OAuth sign-in (experimental)
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Offer Claude account sign-in only if the terms allow it, behind an experimental flag.

## Acceptance criteria
- E04-C16: Claude sign-in is hidden unless the experimental flag is on, and the flag is off by default.
- E04-C17: Enabling the flag shows a risk warning that must be confirmed.
- E04-C18 [manual]: If T01 returned go: a real sign-in works. If T01 returned no-go: this task is closed as not applicable with the reason recorded.

## Out of scope
- Anything the terms forbid.

## Notes
Depends on T01.
