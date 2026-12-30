---
id: T05
epic: E26
title: Paged message list
status: in_progress
issue: 176
branch: feature/176/paged-message-list
pr: 52
---
## Goal
An open chat keeps only a window of its messages in memory and loads older ones when the user scrolls up.

## Acceptance criteria
- E26-C11: Opening a big chat loads only its last 50 messages.
- E26-C12: Scrolling to the top loads the next 50 older messages without the view jumping; back at the bottom, a window over 300 messages is cut to the last 50.
- E26-C13: Sending, compacting and exporting work while only one page is loaded.
- E26-C14 [manual]: The owner's longest real chat opens fast, scrolls up smoothly, and `/compact` works on it.

## Out of scope
- Search inside a chat.

## Notes
- A page is 50 messages (`PAGE_SIZE`); a window over 300 (`MAX_WINDOW`) is cut to its last page when the user scrolls back to the bottom.
- The list asks for one page per arrival near the top: a fast scroll reaches the top before the list has moved back to its place, and asking on every scroll event read the whole chat. Leaving the top, the end of a scroll, or a wheel up after the page arrived asks again.
- The send path, `/compact` and export already read the chat from the core, so they do not depend on the window.
