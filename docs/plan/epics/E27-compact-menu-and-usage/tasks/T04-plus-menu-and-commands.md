---
id: T04
epic: E27
title: The "+" menu and the "/" command list
status: completed
issue: 182
branch: feature/182/plus-menu-and-commands
pr: 56
---
## Goal
Compaction is reached from the message box: from a "+" menu next to file attaching, and from a list that "/" opens.

## Acceptance criteria
- E27-C7: The "+" button opens a menu with "Attach files" and "Compact"; Compact compacts the chat at once, and it is disabled with a reason while an answer streams or no model is available.
- E27-C8: Typing "/" at the start of the box opens the command list; arrows and Enter or Tab pick `/compact`, Esc closes it, and `/compact <text>` still passes its text.

## Out of scope
- Commands other than `/compact`.
