---
id: T03
epic: E06
title: Built-in MCP client
status: created        # created | in_progress | blocked | completed
issue: 58
branch:                # feature/<issue-no>/<short-description>
pr:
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
- E06-C22 [manual]: A real MCP server's tool is called from a chat.

## Out of scope
- MCP resources and prompts; only tools.
