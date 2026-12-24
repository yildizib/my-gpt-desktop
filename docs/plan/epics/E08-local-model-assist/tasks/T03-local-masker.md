---
id: T03
epic: E08
title: Local model as an extra masker
status: created        # created | in_progress | blocked | completed
issue: 41
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Ask the local model to find sensitive values the code filter cannot (names, passwords, secrets in free text) and mask them with the same placeholders and vault.

## Acceptance criteria
- E08-C11: With the local model on, values it finds are masked as placeholders in the outbound request and restored in the answer.
- E08-C12: The code filter always runs first; the local model only adds values and never removes one the code filter masked.
- E08-C13: With the local model off, missing or failing, the message is masked by the code filter alone and no error is shown to the user.
- E08-C14: An answer from the local model that is not valid or names text that is not in the message is ignored.
- E08-C15: The "what the model saw" panel shows which values the local model added.
- E08-C16: With masking off, the local model is not called.

## Out of scope
- Tool results and attachments (they keep the code filter).

## Notes
The local model sees the real text; it stays on this machine. The first request may be slow while Ollama loads the model; the send flow shows progress and does not wait forever (time limit from E08-C3).
