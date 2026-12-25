---
id: T01
epic: E15
title: Export one chat
status: completed
issue: 93
branch: feature/93/export-chat
pr: local (fast-forward into develop)
---
## Goal
Save a chat as Markdown or JSON.

## Acceptance criteria
- E15-C1: A chat exports as Markdown with the title, the date, each message with its role and the code blocks kept, and as JSON with all fields. The export is masked by default.
- E15-C2: The export is written where the user chooses with the system save window on macOS, Linux and Windows, and a failed write says why.
- E15-C3: Attachments of the chat can be included next to the file (files folder) or left out.

## Out of scope
- Folder and project export (T02).
