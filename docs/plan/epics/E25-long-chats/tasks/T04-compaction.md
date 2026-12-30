---
id: T04
epic: E25
title: Compact the older history
status: in_progress
issue: 169
branch: feature/169/compaction
pr:
---
## Goal
When the context budget is passed, the older messages are replaced in the request by a summary.

## Acceptance criteria
- E25-C11: The older messages are summarized by the chat's model; the last messages stay word for word.
- E25-C12: The summary is saved on the chat (with the id of the last message it covers); the next request uses it and does not summarize again until the budget is passed again.
- E25-C13: The original messages are not changed or deleted, and the outbound snapshot shows what was really sent.
- E25-C14: Masking applies to the summary text; a failed summary leaves the request unchanged and shows a clear error.

## Out of scope
- UI (T05).
