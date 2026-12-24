---
id: T04
epic: E06
title: audit-log plugin
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A local record of every payload that leaves the machine.

## Acceptance criteria
- E06-C15: Every outbound payload is recorded locally.
- E06-C16: A record holds the masked payload, never the real masked values.
- E06-C17: The user can open the log location and clear the log.
- E06-C18: The plugin only observes and cannot change a request.

## Out of scope
- Sending logs anywhere.

## Notes
Observe hook on `request:before`.
