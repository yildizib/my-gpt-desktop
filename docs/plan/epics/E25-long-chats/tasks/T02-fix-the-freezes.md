---
id: T02
epic: E25
title: Fix the freezes in big chats
status: created
issue: 167
branch: feature/167/fix-the-freezes
pr:
---
## Goal
Big chats open fast and stay responsive while an answer streams.

## Acceptance criteria
- E25-C4: Opening a chat loads only the newest messages; older ones load when the user scrolls up, and the scroll position does not jump.
- E25-C5: A streamed chunk re-renders only the message that grows, not the list.
- E25-C6: A very big message is rendered cheaply (for example a collapsed "Show all" beyond a size limit) and its full text is still copyable.
- E25-C7: The E25-C3 budget is green on the fixture.

## Notes
Fix what T01 measured, nothing else. The paging touches `list_messages` and the chat store.

## Out of scope
- Compaction (T03 to T05).
