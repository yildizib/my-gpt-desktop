---
id: T03
epic: E25
title: Context budget for each request
status: in_progress
issue: 168
branch: feature/168/context-budget
pr:
---
## Goal
The app knows how many tokens a request carries and what the chat's model allows.

## Acceptance criteria
- E25-C8: A token estimate for a request (text, tool calls, images) exists in `src/lifecycle/context-budget.ts` with unit tests on known strings. It lives in the app, not in the Rust core, because the outbound request is built and masked in the app.
- E25-C9: Each model has a context limit: a built-in table by model id prefix, 4 096 for a local Ollama model (Ollama's default window), and a safe default of 32 000 for an unknown model. Reading the real window from Ollama's model info is left out for now.
- E25-C10: `contextUse` says whether a request would pass 80 % of the limit. Sending is not refused yet: T04 acts on it by compacting, and T05 shows it.

## Out of scope
- Doing the compaction (T04).
