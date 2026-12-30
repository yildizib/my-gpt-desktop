---
id: T05
epic: E25
title: Compaction in the UI
status: completed
issue: 170
branch: feature/170/compaction-ui
pr:
---
## Goal
The user sees how full the context is and can compact by hand.

## Acceptance criteria
- E25-C17: Settings has a switch for automatic compaction (on by default) and the threshold.
- E25-C18 (manual): Check a very long real chat on the desktop.

## Notes
Retired by the owner's decision of 2026-12-31 (E26): the header's context use ("42k / 200k", amber past 80 %, formerly C15) and its "Compact now" button (formerly C16) are removed. `/compact` in the chat replaces the button, and the summary markers stay; both are proven by E26-C7 to E26-C9.

## Out of scope
- Editing the summary.
