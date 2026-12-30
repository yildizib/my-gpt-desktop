---
id: T02
epic: E23
title: Local model section in the Masking tab
status: in_progress
issue: 155
branch: feature/155/masking-local-model
pr:
---
## Goal
The masking model is chosen in the Masking tab.

## Acceptance criteria
- E23-C6: The Masking tab has a "mask with a local model" section (model choice from the added Ollama provider, checkbox group, rule text) moved from the old Ollama tab.
- E23-C7: Without an Ollama provider the section shows "Add Ollama in Providers first".
- E23-C8: Existing masking settings keep working after the move.

## Notes
- The old Server group and the on/off switch are gone: the server (address, remote permission) belongs to the Ollama provider, and the section shows when that provider is added.
- The section keeps a Test button for the chosen model.

## Out of scope
- Changing the masking rules themselves.
