---
id: T07
epic: E04
title: Gemini API key provider
status: completed        # created | in_progress | blocked | completed
issue: 15
branch: feature/15/gemini-api-key
pr: local (fast-forward into develop)
---
## Goal
Use Gemini with a Google AI Studio API key through the normalized provider interface.

## Acceptance criteria
- E04-C24: The provider turns recorded Gemini output into normalized events in a unit test (no network).
- E04-C25 [manual]: A real message to a Gemini model returns a streamed answer in the chat view.

## Out of scope
- Gemini account sign-in (not researched; needs its own feasibility record first).

## Notes
Added at the owner's request on 2026-12-25. Model ids come from current public docs and were not checked against the account's model list.
