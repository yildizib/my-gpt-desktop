---
id: T01
epic: E18
title: Delete for projects and chats
status: completed
issue: 125
branch: hotfix/125/delete-project-and-chat
pr: local (hotfix branch, merged into main and develop)
---
## Goal
Delete a project from its row menu and from its page, and a chat from its row menu, the same way a folder is deleted.

## Acceptance criteria
- E18-C1: The database deletes an empty project and refuses a project that still has folders or chats, with a message that says to move them first; the folders and chats stay in the project.
- E18-C2: The project row menu and the project page offer Delete; for a project with folders or chats the action is disabled and shows the reason; after a delete the project is gone from the sidebar and an open project page closes.
- E18-C3: The chat row menu offers Delete; the chat and its messages are deleted, and when it was the open chat another chat opens.

## Out of scope
- Deleting a project with its content, undo.
