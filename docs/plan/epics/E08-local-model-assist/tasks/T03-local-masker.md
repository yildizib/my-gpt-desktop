---
id: T03
epic: E08
title: Local model as an extra masker
status: completed
issue: 46
branch: feature/46/local-masker
pr: local (fast-forward into develop)
---
## Goal
Ask the local model to find sensitive values the code filter cannot (names, passwords, secrets in free text) and mask them with the same placeholders and vault.

## Acceptance criteria
- E08-C11: With the local model on, values it finds are masked as placeholders in the outbound request and restored in the answer.
- E08-C12: The code filter always runs first; the local model only adds values and never removes one the code filter masked.
- E08-C13: With the local model off, missing or failing, the message is masked by the code filter alone and no error is shown to the user.
- E08-C14: An answer from the local model that is not valid or names text that is not in the message is ignored.
- E08-C15: The "what the model saw" panel lists the values the local model added in its placeholder table, with their kind (NAME, SECRET and so on).
- E08-C16: With masking off, the local model is not called.
- E08-C26: The sent message and a waiting answer appear at once, while the local model is still working; Stop during that wait sends nothing (added at the owner's request).

## Out of scope
- Tool results and attachments (they keep the code filter).

## Notes
The local model sees the real text; it stays on this machine. The first request may be slow while Ollama loads the model; the send flow shows progress and does not wait forever (time limit from E08-C3).
- The model is given the text the code filter left, so it only adds values. Only the newest user message is sent to the model; older messages are covered by the values already in the vault (the chat vault keeps them across restarts).
- A slow model is given up on after 30 seconds and the message goes on with the code filter alone.
