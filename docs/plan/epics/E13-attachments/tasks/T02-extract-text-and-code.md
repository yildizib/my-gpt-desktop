---
id: T02
epic: E13
title: Read text, markdown, code and CSV
status: completed
issue: 82
branch: feature/82/read-text-files
pr: local (fast-forward into develop)
---
## Goal
Turn plain text files into text for the model.

## Acceptance criteria
- E13-C5: Text, markdown, source code, JSON and CSV files are read as UTF-8 text; other common encodings are detected and converted.
- E13-C6: A binary file with a text extension is refused instead of sending garbage.
- E13-C7: A long file is cut at the limit and the message says it was cut.

## Out of scope
- Other formats.
