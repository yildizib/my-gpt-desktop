---
id: T05
epic: E02
title: Settings shell, appearance and project settings
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
The Settings area with its tabs (empty placeholders for Connections and Plugins that later epics fill), the light and dark theme, and the project settings screen.

## Acceptance criteria
- E02-C27: The Settings screen opens from the sidebar and shows the tabs Connections, Plugins and Appearance; switching tabs changes the content.
- E02-C28: The theme switch changes between light and dark and the choice is kept after a restart.
- E02-C29: Project settings (instructions, default model) are saved and read back unchanged.
- E02-C30: The project screen lists the chats of that project and opens one on click.
- E02-C31 [manual]: Both themes match the agreed prototype in spacing and colors.

## Out of scope
- The contents of the Connections tab (E04 T06) and the Plugins tab (E05 T04).
- Applying project instructions to requests (done when the context builder exists in E03).

## Notes
- Design: `docs/wireframes/index.html` (frozen).
