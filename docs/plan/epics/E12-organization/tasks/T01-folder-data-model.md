---
id: T01
epic: E12
title: Folder data model and migration
status: completed
issue: 76
branch: feature/76/folder-data-model
pr: local (fast-forward into develop)
---
## Goal
Store folders and move chats between them without losing any existing data.

## Acceptance criteria
- E12-C1: A folder has a name, a parent folder (or none) and an optional project; a chat has an optional folder.
- E12-C2: Folders nest up to 3 levels; a fourth level, an empty name or a duplicate name in the same place is refused with the reason.
- E12-C3: A folder that has chats or folders cannot be deleted; the core refuses and says why.
- E12-C4: A database from the previous version opens after the update with every chat, project and message intact.

## Out of scope
- Sidebar changes (T02).
