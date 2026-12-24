---
id: T02
epic: E02
title: Sidebar with projects and standalone chats
status: completed        # created | in_progress | blocked | completed
issue: 6
branch: feature/6/sidebar
pr: local (fast-forward into develop)
---
## Goal
A left sidebar with New chat, search, Projects (expandable, with their chats), standalone Chats and Settings.

## Acceptance criteria
- E02-C7: A chat inside a project is listed under that project; a chat without a project is listed under Chats.
- E02-C8: Moving a chat to another project, or out of a project, updates the sidebar without a restart.
- E02-C9: Pinned chats are listed first within their group.
- E02-C10: Search returns chats whose title or message text contains the query.
- E02-C11 [manual]: The sidebar is usable with the keyboard (new chat, move between chats).
- E02-C22: The shortcut for search focuses the search field and the shortcut for new chat creates and opens an empty chat.
- E02-C23: Deleting a chat removes it from the sidebar; if it was open, another chat (or a new empty chat) opens.

## Out of scope
- Nested folders (grouping is project, pin and tag only).
- Plugin-contributed sidebar sections (E05).

## Notes
- State lives in a Zustand store; the data comes from T01.
- Design: [docs/wireframes/index.html](../../../../wireframes/index.html), see the map in `docs/wireframes/README.md`. The design is frozen.

## Follow-up
- #18: arrow keys now move focus between sidebar rows (E02-C11 was answered No by the owner; the cause was not named, so this fixes the likeliest gap: Tab does not reach buttons in macOS WKWebView without Full Keyboard Access). The owner still has to re-check C11.
