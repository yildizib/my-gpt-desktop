---
id: T02
epic: E24
title: Searchable, styled model picker
status: in_progress
issue: 162
branch: feature/162/searchable-model-picker
pr:
---
## Goal
The model box of the composer is a searchable combo with a styled list, grouped by provider (the groups of E23-C9 stay).

## Acceptance criteria
- E24-C4: Typing in the model box filters the models by name; with no match the list says "No match".
- E24-C5: The list keeps the provider groups (OpenAI, Gemini, Claude, Ollama) with a group heading; empty groups are not shown.
- E24-C6: Arrows, Enter and Escape work; the chosen model is used for the next message and the box shows its name.
- E24-C7: The box has the combobox and listbox roles with a label, and a styled list (hover, active and selected rows).

## Notes
`SearchableSelect` (E23 T05) needs group headings and a custom trigger width; extend it, do not copy it.

## Out of scope
- Other selects of the app.
