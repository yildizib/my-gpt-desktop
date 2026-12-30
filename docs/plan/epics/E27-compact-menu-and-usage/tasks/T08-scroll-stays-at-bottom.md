---
id: T08
epic: E27
title: The chat stays at the bottom when it is scrolled to the end (bug)
status: created
issue: 185
branch:
pr:
---
## Goal
When the user scrolls a chat to its end, the view stays there. Today it sometimes jumps back to the top of the chat by itself.

## Acceptance criteria
- E27-C14: After scrolling up and back to the end of a chat (by wheel or by the scrollbar, with or without older pages loaded, while an answer streams or not), the view stays at the bottom and does not move to the top.

## Out of scope
- Changing when older pages are loaded or how the window is trimmed (E26-C12).

## Notes
- Reported by the owner on 2026-12-31. Not reproduced yet in the screen tests (Chromium): wheel and scrollbar to the end, short and tall messages, diagrams, a streaming answer, older pages read with a delay, and the trim of a long window all keep the view at the bottom. The real app runs in WebKit; the exact steps are asked from the owner.
