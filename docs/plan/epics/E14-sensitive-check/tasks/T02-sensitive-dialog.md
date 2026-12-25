---
id: T02
epic: E14
title: Warning dialog with the choices
status: completed
issue: 89
branch: feature/89/sensitive-dialog
pr: local (fast-forward into develop)
---
## Goal
Tell the user what was found and let them choose.

## Acceptance criteria
- E14-C5: When a scan finds something, sending stops and a dialog lists each file with the kinds and counts of findings; the values are hidden until the user shows them.
- E14-C6: With masking on and Ollama not available, a scan by the code filter and the masking rules still happens and the dialog still appears with Cancel and Send only; Mask and send is never offered. With masking off nothing is scanned and no dialog appears.
- E14-C7: Cancel keeps the message and its files in the box; Send sends the original text.
- E14-C8: When nothing is found the message is sent without a dialog.

## Out of scope
- Masking the file (T03).
