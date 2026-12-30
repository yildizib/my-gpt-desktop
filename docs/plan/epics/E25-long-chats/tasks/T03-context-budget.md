---
id: T03
epic: E25
title: Context budget for each request
status: created
issue: 168
branch: feature/168/context-budget
pr:
---
## Goal
The app knows how many tokens a request carries and what the chat's model allows.

## Acceptance criteria
- E25-C8: A token estimate for a request (text, tool results, attachments) exists in the core, with a unit test on known strings.
- E25-C9: Each model has a context limit (built-in table, local models from Ollama's model info, unknown models use a safe default).
- E25-C10: When a request would exceed 80 % of the limit, the core reports that compaction is needed instead of sending.

## Out of scope
- Doing the compaction (T04).
