---
id: T02
epic: E26
title: Layered compaction from the delta
status: in_progress
issue: 173
branch: feature/173/layered-compaction
pr: 49
---
## Goal
The request carries the active segments and the messages after them, and a compaction summarizes only the delta.

## Acceptance criteria
- E26-C3: The history sent is the active segments (oldest first, labelled with their range) and the messages after the newest one, read from the core and not from the screen.
- E26-C4: A compaction keeps the newest messages up to 25 % of the budget word for word (at least 2, no split pair) and summarizes only the older part of the delta, with the last segment as context and a length cap.
- E26-C5: Over 4 segments on a level, or over 20 % of the budget, the oldest 4 merge into one segment a level up, from the segment texts only.
- E26-C6: Right after a compaction the next request does not compact again; a failed summary sends the request unchanged and shows the error.

## Out of scope
- `/compact` and the UI (T03 to T05).
