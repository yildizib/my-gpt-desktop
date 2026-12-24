---
id: T01
epic: E07
title: Real-account checks for Gemini and Claude
status: created        # created | in_progress | blocked | completed
issue: 28
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Try the Gemini and Claude connections with real credentials, which were not available when they were built.

## Acceptance criteria
- E07-C1 [manual]: A real message to a Gemini model with a saved Google AI Studio API key returns a streamed answer in the chat view.
- E07-C2 [manual]: A real Google sign-in (with the user's own Cloud client) works and a message to a Gemini model gets an answer.
- E07-C3 [manual]: A real message to a Claude model with a saved API key returns a streamed answer.

## Out of scope
- Fixing what the checks find; those become their own issues.

## Notes
Moved here from E04 (formerly E04-C25, E04-C29 and E04-C31) by the owner's decision on 2026-12-25. The Gemini model ids, the Google scopes and the project-number header are unverified against a real account.
