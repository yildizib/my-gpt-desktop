---
id: T04
epic: E13
title: Read Word documents
status: completed
issue: 84
branch: feature/84/read-docx
pr: local (fast-forward into develop)
---
## Goal
Read the text of a .docx file.

## Acceptance criteria
- E13-C11: Paragraphs, headings, lists and tables of a .docx are read as text in order; tables become rows of cells.
- E13-C12: A .docx that is damaged, password-protected or a zip bomb (huge once unpacked) is refused with the reason.
- E13-C13 [manual]: A real Word document of the owner reads in a way that is useful to the model.

## Out of scope
- Old .doc files.
