---
id: T03
epic: E14
title: Mask and send
status: completed
issue: 90
branch: feature/90/mask-and-send
pr: local (fast-forward into develop)
---
## Goal
Replace the private values of a file with placeholders, send that, and restore them in the answer.

## Acceptance criteria
- E14-C9: Mask and send replaces every finding in the file's text with placeholders from the chat's vault, and the same value has the same placeholder in the message and in the file.
- E14-C10: The model receives only the masked text of the file; the original file text never goes into the request.
- E14-C11: The answer shows the real values again and "What the model received" shows the masked file text.
- E14-C12 [manual]: A real document of the owner with names and numbers is masked well enough to send (owner's check).

## Out of scope
- Masking images.
