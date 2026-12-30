---
id: T05
epic: E26
title: Paged message list
status: created
issue: 176
branch:
pr:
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
