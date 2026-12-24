---
id: T06
epic: E02
title: Model and project pickers under the message box; rename a chat
status: completed
issue: 25
branch: feature/25/chat-controls-and-rename
pr: local (fast-forward into develop)
---
## Goal
Move the model and project pickers from the chat header to the area under the message box, where they are easier to reach. The header keeps the title and the delete button, and the title can be renamed. The project picker stays usable with many projects.

## Acceptance criteria
- E02-C32: The model and project pickers are under the message box, not in the header; the header keeps the title and the delete button.
- E02-C33: Clicking the title edits it; Enter saves, Escape cancels, an empty title is refused, and the new title is kept after a restart.
- E02-C34: The project picker is a searchable list that shows at most 5 projects at first, filters as the user types, and always offers "No project".
- E02-C35 [manual]: The new layout looks right and is comfortable to use.

## Out of scope
- Renaming projects from the chat (done on the project screen).
- A search over models.

## Notes
- Design change decided by the owner on 2026-12-25; it replaces the header pickers of the frozen prototype `docs/wireframes/index.html`. The prototype is not edited, so the theme comparison test (E02-C31) skips the pickers.
- #26: when a signed-in ChatGPT account's model list cannot be loaded, the app shows an error instead of the built-in list, which may offer models the account does not have.
