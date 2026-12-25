---
id: T04
epic: E14
title: Images in the check
status: completed
issue: 91
branch: feature/91/images-in-check
pr: local (fast-forward into develop)
---
## Goal
Treat images honestly: they cannot be masked.

## Acceptance criteria
- E14-C13: An image in a message shows the dialog while masking is on, with Cancel and Send only and the reason that text in an image cannot be masked.
- E14-C14: The text in an image is read by a local vision model (for example gemma4:e2b) when one is installed and is scanned like any other text; its findings are listed in the dialog. Without a vision model the dialog says the image could not be checked. A pages limit and a time limit keep a slow model from blocking the send.
- E14-C15: A scanned PDF (no text) shows the dialog with the note that it could not be checked, with Cancel and Send only.

## Out of scope
- OCR.
