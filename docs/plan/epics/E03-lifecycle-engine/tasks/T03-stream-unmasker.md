---
id: T03
epic: E03
title: Buffered stream unmasker
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Restore placeholders in a streamed answer even when a placeholder is split across chunks.

## Acceptance criteria
- E03-C13: A placeholder split across two chunks is restored in the output.
- E03-C14: A placeholder split across three or more chunks is restored in the output.
- E03-C15: Text without placeholders is passed through with only the delay needed to hold a possible partial prefix.
- E03-C16: When the stream ends, a buffered partial that never completed is flushed unchanged.
- E03-C17: A property test over random chunk splits gives the same output as unmasking the whole text at once.

## Out of scope
- Plugin-specific unmasking; the core provides this one for all plugins.

## Notes
Example split: `<EMA` + `IL_1>`. The prototype shows the end result only.
