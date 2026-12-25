---
id: T03
epic: E15
title: Export menu, options and the privacy choice
status: completed
issue: 95
branch: feature/95/export-menu
pr: local (fast-forward into develop)
---
## Goal
Reach export from the menus and choose what goes in.

## Acceptance criteria
- E15-C8: Export is in the context menu of a chat, a folder and a project, and in the chat header menu.
- E15-C9: The export dialog offers Masked (the default) and Raw, and Include files; picking Raw needs a deliberate choice and shows a warning that real private values and original files are included.
- E15-C10: A masked export contains placeholders instead of the real values in messages and in file text, found with the chat's vault, the code filter and the masking rules (the local model is an optional extra pass); it has no original files.
- E15-C11 [manual]: An exported chat of the owner reads well in a Markdown viewer (owner's check).

## Out of scope
- Import.
