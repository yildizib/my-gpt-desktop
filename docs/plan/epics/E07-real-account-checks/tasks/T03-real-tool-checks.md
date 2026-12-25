---
id: T03
epic: E07
title: Real-environment checks for SSH and MCP tools
status: created        # created | in_progress | blocked | completed
issue: 105
branch:
pr:
---
## Goal
Try the built-in tools against a real host and a real MCP server. They were moved here from E06 so that E06 could close; the code and its automatic tests are done, only the real try is open.

## Acceptance criteria
- E07-C6 [manual]: A real read-only command on a test host returns masked output to the model (moved from E06).
- E07-C7 [manual]: A real MCP server's tool is called from a chat (moved from E06).
- E07-C8 [manual]: A real host answers a command with a key file and with a password (moved from E06).
- E07-C9 [manual]: On a fresh start with nothing connected the app shows no GPT models, the message is clear, and connecting an account or the local model fixes it (moved from E12).

## Notes
The server side of the MCP check was verified with a real filesystem MCP server through the ignored Rust test (`MCP_REAL_DIR`, `MCP_REAL_NPX`). A stdio command needs an absolute path; on Windows it also needs `npx.cmd`.

## Out of scope
- New features. Bugs found here are fixed under their own issues.
