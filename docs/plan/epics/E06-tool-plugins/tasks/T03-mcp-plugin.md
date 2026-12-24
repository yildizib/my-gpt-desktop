---
id: T03
epic: E06
title: mcp plugin
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Connect MCP servers and expose their tools through the registry.

## Acceptance criteria
- E06-C10: A stdio MCP server can be started and stopped from the plugin.
- E06-C11: An http MCP server can be connected.
- E06-C12: The tools a server lists appear in the registry.
- E06-C13: A server crash is shown as an error and does not crash the app.
- E06-C14: A server is not started unless the plugin has the process permission.

## Out of scope
- MCP resources and prompts (tools only in v1).

## Notes

