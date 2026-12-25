---
id: T04
epic: E07
title: Real-file checks for attachments
status: created        # created | in_progress | blocked | completed
issue: 113
branch:
pr:
---
## Goal
Try the document readers and the document question with the owner's own files. They were moved here from E13 so that E13 could close; the code and its automatic tests are done, only the real try is open.

## Acceptance criteria
- E07-C10 [manual]: A real PDF of the owner (a report with headings and a table) reads in a way that is useful to the model (moved from E13).
- E07-C11 [manual]: A real Word document of the owner reads in a way that is useful to the model (moved from E13).
- E07-C12 [manual]: A real Excel file of the owner reads in a way that is useful to the model (moved from E13).
- E07-C13 [manual]: A chat with a document and a question about it is answered from the document, with a real OpenAI account (moved from E13).

## Out of scope
- New features. Bugs found here are fixed under their own issues.
