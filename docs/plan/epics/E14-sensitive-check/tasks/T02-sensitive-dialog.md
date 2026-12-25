---
id: T02
epic: E14
title: Warning dialog with the choices
status: created
issue: 89
branch:
pr:
---
## Goal
Tell the user what was found and let them choose.

## Acceptance criteria
- E14-C5: When a scan finds something, sending stops and a dialog lists each file with the kinds and counts of findings; the values are hidden until the user shows them.
- E14-C6: With Ollama available and masking on the dialog offers Cancel, Send and Mask and send; with Ollama not available it offers only Cancel and Send.
- E14-C7: Cancel keeps the message and its files in the box; Send sends the original text.
- E14-C8: When nothing is found the message is sent without a dialog.

## Out of scope
- Masking the file (T03).
