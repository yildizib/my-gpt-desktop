---
id: T04
epic: E14
title: Images in the check
status: created
issue: 91
branch:
pr:
---
## Goal
Treat images honestly: they cannot be masked.

## Acceptance criteria
- E14-C13: An image in a message always shows the dialog while masking is on, with Cancel and Send only and the reason that text in an image cannot be masked.
- E14-C14: When Ollama has a vision model, text found in the image is reported in the dialog; without one, the dialog still warns.
- E14-C15: A scanned PDF is handled like an image.

## Out of scope
- OCR.
