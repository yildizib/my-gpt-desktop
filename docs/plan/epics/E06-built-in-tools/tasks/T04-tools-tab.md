---
id: T04
epic: E06
title: Tools tab in Settings
status: created        # created | in_progress | blocked | completed
issue: 59
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
One place in Settings to set up the SSH hosts and the MCP servers: add, edit, delete, switch on or off, and test each. It replaces the empty Plugins tab.

## Acceptance criteria
- E06-C23: The Settings tab "Plugins" is replaced by "Tools", with a section "SSH hosts" and a section "MCP servers"; nothing is on at first.
- E06-C24: An SSH host entry (a name, the host, the user and the port) can be added, edited, switched on or off and deleted.
- E06-C25: The SSH tool does nothing for a host that is not listed and switched on.
- E06-C26: "Test" on an SSH host runs a harmless check (it connects and runs no user command) and shows the result in plain words: it works, the host key is unknown or has changed, the connection failed or timed out, or the login was refused.
- E06-C27: An MCP server entry (a name and either a command with arguments or an http address) can be added, edited, switched on or off and deleted.
- E06-C28: "Test" on an MCP server connects, lists its tools and shows their names, or shows the reason it failed; the test never calls a tool.
- E06-C29: An invalid entry (an empty host, a bad port, a missing command or address) shows the reason next to the field and is not saved.
- E06-C30: The choices are restored after a restart.
- E06-C31 [manual]: The tab is understandable and looks like the other Settings tabs.

## Out of scope
- Importing and exporting tool setups.

## Notes
Added on 2026-12-25 at the owner's request: add, delete, edit and test for both SSH and MCP. The test of an SSH host and of an MCP server runs in the Rust core, like the tools themselves. The SSH tool (T02) and the MCP client (T03) read the entries saved here, so T04 can be built after them or its screen first with the tests answered by the core's own checks.
