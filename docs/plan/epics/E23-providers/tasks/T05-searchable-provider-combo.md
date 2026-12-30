---
id: T05
epic: E23
title: Searchable, styled provider combo
status: in_progress
issue: 159
branch: feature/159/provider-combo
pr:
---
## Goal
The Kind control of the Add provider form is a searchable combo box with a styled list, in place of the plain select.

## Acceptance criteria
- E23-C14: Typing in the Kind box filters the five kinds by their title; with no match the list says "No match".
- E23-C15: The list works with the keyboard (arrows, Enter, Escape) and the mouse; a kind that is already added is shown disabled and cannot be chosen.
- E23-C16: The combo has the combobox and listbox roles with a label, and a styled list (hover, active and selected rows).

## Out of scope
- Other selects of the app (MCP kind, models).
- New provider kinds.
