---
id: T01
epic: E10
title: Markdown polish
status: created        # created | in_progress | blocked | completed
issue: 62
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Make the ordinary markdown of an answer look right and make code easy to use.

## Acceptance criteria
- E10-C1: A fenced code block is shown with syntax colours for its language and the language name above it.
- E10-C2: Every code block has a "Copy" button that copies exactly the code, and says it copied.
- E10-C3: Inline code, block quotes, tables, task lists and links render in the style of the app; links open in the system browser and never inside the app window.
- E10-C4: A long code line scrolls sideways inside its block and does not widen the message.
- E10-C5: A code block that is still being streamed (no closing fence yet) renders without errors and without flicker of the rest of the message.
- E10-C6: A code block with an unknown language is shown as plain code.
- E10-C7 [manual]: A long answer with code, a table and a quote looks right in the light and the dark theme.

## Out of scope
- Math, diagrams and HTML preview (T02 to T04).

## Notes
Added on 2026-12-25 at the owner's request. Colours follow the theme.
