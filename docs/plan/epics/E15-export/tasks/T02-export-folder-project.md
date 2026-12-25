---
id: T02
epic: E15
title: Export a folder or a project
status: completed
issue: 94
branch: feature/94/export-tree
pr: local (fast-forward into develop)
---
## Goal
Save a whole folder or project as a ZIP.

## Acceptance criteria
- E15-C4: A folder or project exports as a ZIP with the same folder structure, one Markdown file per chat and a manifest.json that lists chats, folders, tags and files.
- E15-C5: With files included in a raw export the original attachments are in a files folder and each chat file links to its own; a masked export contains no original files, only the masked text of documents.
- E15-C6: A chat, folder or project name with characters that are not allowed in file names (or two with the same name) still gives unique, valid file names.
- E15-C7: Exporting a large project (hundreds of chats) does not freeze the window and shows progress.

## Out of scope
- Import.
