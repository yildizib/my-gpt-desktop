---
id: T07
epic: E27
title: A finished block can be previewed while the answer still streams (bug)
status: completed
issue: 184
branch: feature/184/preview-while-streaming
pr: 58
---
## Goal
A math, diagram, html or markdown block whose closing fence has arrived shows its Preview while the rest of the answer is still streaming. Today every block is held in Code, with Code and Preview disabled, until the whole answer is done.

## Acceptance criteria
- E27-C13: While an answer streams, a block whose closing fence (or closing `$$`) has arrived shows its Preview and Code and Preview can be switched; a block still open shows its code only, as before (E10-C5, E10-C12, E10-C17 stay true).

## Out of scope
- Drawing a block before its closing fence arrives, and changing how a finished answer looks.

## Notes
- Reported by the owner on 2026-12-31 with a screenshot: math blocks in an answer stay in Code while the answer streams.
