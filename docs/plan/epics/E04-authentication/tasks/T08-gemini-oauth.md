---
id: T08
epic: E04
title: Gemini sign-in with a user-owned Google Cloud client
status: completed        # created | in_progress | blocked | completed
issue: 17
branch: feature/17/gemini-oauth
pr: local (fast-forward into develop)
---
## Goal
Sign in with a Google account for the Gemini API through the official OAuth flow, using a Google Cloud Desktop client the user creates (ADR 0005).

## Acceptance criteria
- E04-C26: The sign-in uses PKCE and offline access with the user's own client, rejects a forged callback, and never sends the client secret anywhere but the token endpoint.
- E04-C27: An expired token is refreshed first; a refresh Google rejects removes the session and asks to sign in again.
- E04-C28: Signing out revokes the token and removes the session from the keychain; the client stays.

## Out of scope
- Reusing the Gemini CLI or Antigravity sign-in (forbidden by Google's terms, ADR 0005).
- The app's own verified Google client for other users.

## Notes
Added at the owner's request on 2026-12-25. The scopes (`cloud-platform`, `generative-language.retriever`) and the `x-goog-user-project` header (the project number from the client ID) come from public documentation found by web search and were not tried against a real account.
- 2026-12-25: the manual check with a real Google sign-in (formerly E04-C29) moved to E07-C2 at the owner's decision; no real account was available.
