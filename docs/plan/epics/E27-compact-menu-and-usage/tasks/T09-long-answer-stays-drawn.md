---
id: T09
epic: E27
title: A very long streamed answer stays drawn and light (bug)
status: completed
issue: 186
branch: feature/186/long-answer-stays-drawn
pr: 59
---
## Goal
A very long answer, with many formulas or code blocks, streams without the screen going white and without memory growing with every delta. Today every delta parses and draws the whole answer again (markdown, highlighting, KaTeX), so the work grows with the square of its length; the window stays white while it scrolls.

## Acceptance criteria
- E27-C15: While a long answer with formulas streams (400 parts), the screen keeps drawing: the longest frame gap in the last third of the stream stays under 100 ms, and the parts already finished are not parsed again on each delta.
- E27-C16 [manual]: The owner streams a very long answer with formulas in the real app; the text stays drawn while it arrives and while scrolling.

## Out of scope
- Clipping long answers while they stream (E25-C6 stays as it is), and a new markdown parser.

## Notes
- Reported by the owner on 2026-12-31 with a screenshot: a long answer with math blocks, a white area under the text while it streams.
