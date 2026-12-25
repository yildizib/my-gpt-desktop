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
One place in Settings to switch the tools on, list the SSH hosts that are allowed and add MCP servers. It replaces the empty Plugins tab.

## Acceptance criteria
- E06-C23: The Settings tab "Plugins" is replaced by "Tools", which lists the SSH tool and the MCP servers with an on/off switch each; everything is off at first.
- E06-C24: Allowed SSH hosts can be added and removed, and the SSH tool does nothing for a host that is not listed.
- E06-C25: An MCP server (stdio command or http address) can be added, edited, switched on and removed.
- E06-C26: The choices are restored after a restart.
- E06-C27 [manual]: The tab is understandable and looks like the other Settings tabs.

## Out of scope
- Importing and exporting tool setups.
