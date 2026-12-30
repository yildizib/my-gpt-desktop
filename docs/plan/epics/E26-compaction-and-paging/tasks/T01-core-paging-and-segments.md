---
id: T01
epic: E26
title: Core paging and summary segments
status: in_progress
issue: 172
branch: feature/172/core-paging-and-segments
pr: 48
---
## Goal
The core can give a page of a chat's messages, the messages after an id, and the chat's summary segments.

## Acceptance criteria
- E26-C1: `list_messages_page` returns at most `limit` messages before a given id (the newest when none is given) in ascending order, and says whether older ones exist; `list_messages_after` returns the messages after an id.
- E26-C2: Summary segments are stored per chat with a level and a range; adding one and merging the oldest ones into a higher level keeps the active segments in order and without overlap; migration 10 moves an existing chat summary into one level-0 segment.

## Out of scope
- Using them in the app (T02, T05).
