---
id: T05
epic: E03
title: Tool-call loop
status: completed
issue: 39
branch: feature/39/tool-call-loop
pr: local (fast-forward into develop)
---
## Goal
Execute model tool calls safely: unmask only after approval, mask results before they go back.

## Acceptance criteria
- E03-C25: Tool arguments are unmasked only after the user approved the call.
- E03-C26: A denied tool call is never executed and the model is told it was denied.
- E03-C27: A tool result is masked again before it is sent back to the model.
- E03-C28: The loop continues until the model answers without a tool call.
- E03-C29: The loop stops with an error after a configured maximum number of iterations.

## Out of scope
- The concrete tools (E06).

## Notes
Reference: `docs/architecture/chat-lifecycle.md`. Stages 8 and 9.
- Built as an engine with injected model, tools and approval; wiring the loop into the real provider streams comes with the first concrete tool (E06), because no provider request carries tool definitions yet.
