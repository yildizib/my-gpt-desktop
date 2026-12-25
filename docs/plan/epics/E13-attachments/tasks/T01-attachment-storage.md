---
id: T01
epic: E13
title: Attachment storage and the upload control
status: completed
issue: 81
branch: feature/81/attachment-storage
pr: local (fast-forward into develop)
---
## Goal
Choose files in the message box, keep them with the chat and show them on the message.

## Acceptance criteria
- E13-C1: Files can be added with a button and by drag and drop; each one is shown as a chip with its name and size and can be removed before sending.
- E13-C2: A file is copied into the app data folder under the chat and recorded in the database; deleting the chat deletes its files.
- E13-C3: A file that is too big (over the limit shown in the error) or of an unsupported kind is refused with the reason, and the other files still attach.
- E13-C4: The kind of a file is decided by its content, not only its extension.

## Out of scope
- Reading the content (T02 to T05).
