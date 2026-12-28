---
id: T01
epic: E02
title: SQLite schema and data access
status: completed        # created | in_progress | blocked | completed
issue: 5
branch: feature/5/sqlite-schema
pr: local (fast-forward into develop)
---
## Goal
Store projects, chats and messages locally, with a nullable project on each chat, and leave room for the vault and outbound snapshots that E03 needs.

## Acceptance criteria
- E02-C1: A chat can be created without a project and with a project; both are read back unchanged.
- E02-C2: Messages of a chat are returned in the order they were added.
- E02-C4: Deleting a chat deletes its messages.
- E02-C5: Pin and tag changes on a chat are saved and read back.
- E02-C6: Migrations run on an empty database and are safe to run a second time.

## Out of scope
- The vault and outbound snapshot tables (created in E03, but the migration mechanism must allow adding them).
- Database encryption (SQLCipher is an optional setting, decided later).

## Notes
- Raw message text is stored; masking happens only at the outbound boundary (see the brainstorm).
- Tokens are never stored in this database.
- Criterion E02-C3 ("Deleting a project does not delete its chats; the chats become standalone.") is retired: E18-C1 and ADR 0007 replaced it, a project with folders or chats is not deleted. Its test was replaced by the E18_C1 tests. The number is not reused, and the E02 evidence files keep the old row as history.
