---
id: T06
epic: E04
title: "Settings: Connections tab"
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
The Connections tab with the cards of the agreed prototype for the providers that are offered (OpenAI and Gemini), and the connection dots in the sidebar.

## Acceptance criteria
- E04-C19: The tab shows OpenAI account, OpenAI API key, Gemini account and Gemini API key, each with its status.
- E04-C20: Connecting or disconnecting updates the card and the connection dots in the sidebar.
- E04-C21: A saved API key is never shown again in the input.
- E04-C23 [manual]: The tab matches the prototype.

## Out of scope
- New providers.
- Claude (account sign-in is not allowed, ADR 0004; the Claude API key comes back in T09).

## Notes
Design: `docs/wireframes/index.html`, Settings, Connections. The prototype's Claude cards are left out until T09. E04-C22 (the Claude account warning) was dropped with T05.
