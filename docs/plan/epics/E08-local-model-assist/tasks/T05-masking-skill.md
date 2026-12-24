---
id: T05
epic: E08
title: Masking skill for the local model
status: completed
issue: 45
branch: feature/45/masking-skill
pr: local (fast-forward into develop)
---
## Goal
The user decides what the local model should mask by editing a "skill": a plain-text instruction that is sent to the model together with every message. It lives in the same Settings card as the Ollama setup.

## Acceptance criteria
- E08-C21: The local model card has a "Masking skill" text area that starts with a built-in default skill and can be edited.
- E08-C22: The edited skill is saved and restored after a restart, and "Reset to default" brings the built-in one back.
- E08-C23: The prompt for the local model contains the skill and the message, and asks for an answer that the masker can read (a JSON list of exact pieces of the message).
- E08-C24: An empty skill is replaced by the default, so the local model is never asked without instructions.
- E08-C27: The masking skill text area is as wide as its card and has a fixed height without a resize handle (added at the owner's request).

## Out of scope
- Sending the prompt and using the answer (T03).
- Importing skills from files or sharing them.

## Notes
Added on 2026-12-25 at the owner's request. T03 builds on this task. The skill is the user's own text; it is sent only to the local model.
- The default skill is the owner's own Turkish text (2026-12-25, #49), since the owner's messages and the models they use are Turkish. It is product data the user can edit, not documentation. A skill the user saved earlier stays as saved; only an empty (never edited) skill follows the default.
