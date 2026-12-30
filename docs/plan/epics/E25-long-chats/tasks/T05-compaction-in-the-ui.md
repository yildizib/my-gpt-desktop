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
- E25-C15: The chat header shows context use (for example "42k / 200k") and turns amber past 80 %.
- E25-C16: A "Compact now" action runs the compaction and the list shows a marker "Earlier messages summarized" where it applies; the summary text can be opened.
- E25-C17: Settings has a switch for automatic compaction (on by default) and the threshold.
- E25-C18 (manual): Check a very long real chat on the desktop.

## Out of scope
- Editing the summary.
