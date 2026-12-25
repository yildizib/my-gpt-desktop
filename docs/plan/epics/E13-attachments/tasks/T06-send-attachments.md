---
id: T06
epic: E13
title: Send attachments to the model
status: completed
issue: 86
branch: feature/86/send-attachments
pr: local (fast-forward into develop)
---
## Goal
Put the extracted text and the images into the request and show them in the chat.

## Acceptance criteria
- E13-C17: The request carries each document as labelled text and each image as an image input; the message shows its files.
- E13-C18: The total size of all files in a request is limited and a message over the limit is refused before sending with the reason.
- E13-C19: A model or provider that cannot take images says so instead of dropping the image silently.
- E13-C20 [manual]: A chat with a document and a question about it is answered from the document (real OpenAI check).

## Out of scope
- Sensitive-data check (E14).
