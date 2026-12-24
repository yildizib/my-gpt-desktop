---
id: T09
epic: E04
title: Claude API key back in the UI
status: created        # created | in_progress | blocked | completed
issue: 24
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Offer the Claude API key card and the Claude models again. The provider itself exists since T04 and was hidden from the UI on the owner's decision; this task is deliberately last.

## Acceptance criteria
- E04-C30: The Connections tab shows a Claude API key card with its status, and the sidebar shows a Claude connection dot.
- E04-C31 [manual]: A real message to a Claude model with a saved API key returns a streamed answer.

## Out of scope
- Claude account sign-in (forbidden by Anthropic's terms, ADR 0004).

## Notes
Decided by the owner on 2026-12-25: Claude is connected with an API key only, later.
