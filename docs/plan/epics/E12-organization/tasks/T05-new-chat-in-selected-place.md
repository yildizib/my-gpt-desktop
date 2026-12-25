---
id: T05
epic: E12
title: New chat opens in the selected project or folder
status: completed
issue: 101
branch: feature/101/new-chat-in-selected-place
pr: local (fast-forward into develop)
---
## Goal
A new chat starts where the user is working: in the selected project or folder, not always at the top level.

## Notes
- The selected place is the project or folder row the user last clicked in the sidebar. Opening a chat selects that chat's place (its folder, else its project, else none). Clicking the Chats title or a standalone chat clears the selection.
- The selected row is highlighted so the user can see where a new chat will go. The New chat button says where ("New chat in Reports") while a place is selected.
- A chat in a folder takes the folder's project (same rule as moving a chat into a folder).

## Acceptance criteria
- E12-C15: The core creates a chat inside a folder (it takes the folder's project) or inside a project; with neither it creates a standalone chat. An unknown folder or project is refused with the reason.
- E12-C16: With a project or folder selected, New chat (the button and Cmd+N) opens the new chat in it, and the place is opened in the tree so the chat is visible.
- E12-C17: The selected place is highlighted and named on the New chat button; the selection follows the open chat, and clicking the Chats title clears it so the next chat is standalone.
- E12-C18 [manual]: Working inside one project or folder and pressing Cmd+N feels natural; the new chat lands where the owner expects.

## Out of scope
- Choosing the place in a dialog before the chat is made.
- Remembering the selection after a restart.
