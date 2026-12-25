---
id: T05
epic: E13
title: Read Excel workbooks
status: completed
issue: 85
branch: feature/85/read-xlsx
pr: local (fast-forward into develop)
---
## Goal
Read the sheets of a .xlsx file.

## Acceptance criteria
- E13-C14: Every sheet is read as rows of cells with the sheet name; formulas give their value.
- E13-C15: A sheet over the row limit is cut and the message says so; a damaged or password-protected workbook is refused with the reason.
- E13-C16 [manual]: A real Excel file of the owner reads in a way that is useful to the model.

## Out of scope
- Old .xls files, charts.
