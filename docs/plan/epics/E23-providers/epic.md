---
id: E23
title: One Providers screen and a grouped model picker (v0.2.6)
status: created        # created | in_progress | blocked | completed
issue: 153
---
## Goal
All connections live in one Providers tab: an Add menu on top, and per row a status, test, edit and delete. Ollama becomes a provider, the masking model is chosen in the Masking tab, and the chat model picker is grouped by provider. Shipped as v0.2.6 together with E22.

## Owner decisions (2026-12-30)
- Kinds: OpenAI OAuth, OpenAI API, Gemini OAuth, Claude API, Ollama API; all visible in the Add menu (hiding goes away).
- Test = fetch the model list (no cost).
- The Ollama tab goes; the masking model is chosen from the added Ollama provider's models.
- Assistant proposal, accepted with the plan: at most one record per kind; an added kind is disabled in the Add menu.

## Order
T01 Providers tab, T05 searchable provider combo (added 2026-12-30 at the owner's request), T02 Masking tab, T03 grouped picker, T04 release v0.2.6. Starts after E22. If E23 grows, it may move to v0.2.7 (owner decides).

## Out of scope
- Several records of the same kind.
- New provider kinds.
- Claude subscription sign-in (ADR 0004).
