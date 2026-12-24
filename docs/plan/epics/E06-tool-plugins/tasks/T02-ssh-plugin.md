---
id: T02
epic: E06
title: ssh plugin
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Run commands on hosts after the user approves, with the approval dialog from the prototype.

## Acceptance criteria
- E06-C4: A command is not executed before the user approves it.
- E06-C5: The approval dialog shows the placeholder version and the real command and host side by side.
- E06-C6: Host keys are checked against known hosts and an unknown host needs an explicit confirmation.
- E06-C7: A command has a timeout and its output is limited in size.
- E06-C8: The plugin stores no credentials; keys come from the agent or the keychain.
- E06-C9 [manual]: A real read-only command on a test host returns masked output to the model.

## Out of scope
- Interactive shells and file transfer.

## Notes
Design: `docs/wireframes/index.html`, tool card and approval dialog.
