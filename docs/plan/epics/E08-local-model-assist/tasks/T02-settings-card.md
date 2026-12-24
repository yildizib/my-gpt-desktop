---
id: T02
epic: E08
title: Settings card for the local model
status: created        # created | in_progress | blocked | completed
issue: 41
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A card in the Settings panel to turn the local model on, set the address, choose an installed model and test it.

## Acceptance criteria
- E08-C6: The Settings panel has a "Local model (Ollama)" card with an on/off switch, an address field and a model picker.
- E08-C7: "Test" shows whether Ollama answers and which model was used; when it is missing the card says so in plain words and the app keeps working.
- E08-C8: The model picker lists the installed models; when none can be listed it shows a hint, not an error dialog.
- E08-C9: The choices are saved and restored after a restart.
- E08-C10 [manual]: The card matches the look of the other Settings cards and is understandable without reading docs.

## Out of scope
- Installing Ollama or pulling models.
