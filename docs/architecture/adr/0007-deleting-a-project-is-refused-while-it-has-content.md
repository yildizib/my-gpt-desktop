# 0007: Deleting a project is refused while it has folders or chats

- Status: accepted (2026-12-25, owner's decision)
- Date: 2026-12-25
- Related issue: #125
- Changes: E02-C3 and E12-C1

## Context
Since E02 the database could delete a project and left its chats (and, since E12, its folders) as standalone items. No command or button used this, so a project could not be deleted at all. Folders already follow a different rule: a folder with folders or chats in it is not deleted, and the menu says why.

## Decision
A project behaves like a folder: an empty project can be deleted; a project that still has folders or chats is refused with "The project still has folders or chats in it. Move them first." The check runs in the database and in the menu, which disables Delete and shows the reason.

## Consequences
- Nothing is lost by deleting a project; the user moves the content first.
- E02-C3 ("deleting a project keeps its chats as standalone chats") and E12-C1's part about deleting a project no longer describe the behaviour; their tests now check the refusal and carry E18-C1.
