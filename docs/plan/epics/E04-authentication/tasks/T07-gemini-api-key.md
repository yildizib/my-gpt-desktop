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

## Out of scope
- Gemini account sign-in (not researched; needs its own feasibility record first).

## Notes
Added at the owner's request on 2026-12-25. Model ids come from current public docs and were not checked against the account's model list.
- 2026-12-25: the manual check with a real Gemini key (formerly E04-C25) moved to E07-C1 at the owner's decision; no real account was available.
