---
id: T08
epic: E27
title: The chat stays at the bottom when it is scrolled to the end (bug)
status: completed
issue: 185
branch: feature/185/scroll-stays-at-bottom
pr: 61
---
## Goal
When the user scrolls a chat to its end, the view stays there. Today it sometimes jumps back to the top of the chat by itself.

## Acceptance criteria
- E27-C14: After scrolling up and back to the end of a chat (by wheel or by the scrollbar, with or without older pages loaded, while an answer streams or not), the view stays at the bottom and does not move to the top.

## Out of scope
- Changing when older pages are loaded or how the window is trimmed (E26-C12).

## Notes
- Reported by the owner on 2026-12-31. Not reproduced yet in the screen tests (Chromium): wheel and scrollbar to the end, short and tall messages, diagrams, a streaming answer, older pages read with a delay, and the trim of a long window all keep the view at the bottom. The real app runs in WebKit; the exact steps are asked from the owner.
- 2026-12-31: the owner no longer sees the jump in the app after the T09 fix (a long answer was parsed whole on every delta and the window stopped drawing). No code change was needed. `tests/screen/scroll-stays-at-bottom.spec.ts` keeps E27-C14 as a regression test: back at the end by wheel or scrollbar with four older pages loaded (read with a delay, as over IPC), and while an answer streams. A streamed part is followed on the next frame, so one check right after a part arrives can see the view away from the end; the test allows one such check in a row and fails on a longer gap or a move to the upper half of the list. The screen test mock gains `pageDelayMs` for this.
