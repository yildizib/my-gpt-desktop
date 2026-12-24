---
id: T04
epic: E04
title: Claude API key provider
status: completed        # created | in_progress | blocked | completed
issue: 13
branch: feature/13/claude-api-key
pr: local (fast-forward into develop)
---
## Goal
Use Claude with an API key through the normalized provider interface.

## Acceptance criteria
- E04-C14: The provider turns recorded Claude output into normalized events in a unit test (no network).
- E04-C15: An invalid key shows a clear error in the chat and the app keeps running.

## Out of scope
- Claude OAuth (T05).

## Notes
Interface from E02 T04.
