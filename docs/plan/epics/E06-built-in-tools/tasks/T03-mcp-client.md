---
id: T03
epic: E06
title: Built-in MCP client
status: completed
issue: 58
branch: feature/58/mcp-client
pr: local (fast-forward into develop)
---
## Goal
Connect MCP servers the user added and offer their tools to the model through the registry.

## Acceptance criteria
- E06-C16: A stdio MCP server can be started and stopped by the app.
- E06-C17: An http MCP server can be connected.
- E06-C18: The tools a server lists appear in the registry, with the server name in the tool name so names never clash.
- E06-C19: A server crash or timeout is shown as an error and does not crash the app.
- E06-C20: Only servers the user added and switched on are started; none starts by itself.
- E06-C21: Calls to MCP tools go through the same approval and masking as every other tool.
Moved by the owner's decision (not tried yet): the real MCP tool check is now E07-C7 in E07-T03.

## Out of scope
- MCP resources and prompts; only tools.

## Notes
Servers are kept in `mcp-servers.json` in the app data folder and connect when the next request is built, never at start-up. A GUI app does not see the shell's PATH, so a stdio command should be an absolute path (for example the full path of `npx`). The real server check moved to E07-C7.
