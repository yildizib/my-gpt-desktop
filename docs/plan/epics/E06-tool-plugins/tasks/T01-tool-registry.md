---
id: T01
epic: E06
title: Tool registry
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
One registry that tool plugins use to offer tools to the model.

## Acceptance criteria
- E06-C1: A registered tool's name and schema are included in the provider request.
- E06-C2: Registering a tool name that already exists is rejected.
- E06-C3: A tool call from the model is routed to the plugin that registered the tool.

## Out of scope
- Concrete tools.

## Notes
Consumed by `ssh` and `mcp`.
