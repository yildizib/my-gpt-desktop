---
id: T03
epic: E13
title: Read PDF
status: completed
issue: 83
branch: feature/83/read-pdf
pr: local (fast-forward into develop)
---
## Goal
Read the text of a PDF.

## Acceptance criteria
- E13-C8: The text of a PDF is read page by page in order and each page is marked.
- E13-C9: A PDF without any text (scanned) is told apart and reported as "no text, cannot be checked"; it is not read by OCR in this version. A password-protected or damaged PDF is refused with the reason.
- E13-C10 [manual]: A real PDF of the owner (a report with headings and a table) reads in a way that is useful to the model.

## Out of scope
- OCR.
