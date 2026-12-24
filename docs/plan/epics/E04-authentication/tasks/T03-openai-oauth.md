---
id: T03
epic: E04
title: OpenAI OAuth sign-in
status: completed        # created | in_progress | blocked | completed
issue: 12
branch: feature/12/openai-oauth
pr: local (fast-forward into develop)
---
## Goal
Sign in with a ChatGPT account through a localhost loopback callback.

## Acceptance criteria
- E04-C8: The callback listens only on `127.0.0.1` on a random port and stops after one callback.
- E04-C9: A callback whose `state` does not match is rejected.
- E04-C10: The flow uses PKCE.
- E04-C11: An expired access token is refreshed automatically before a request.
- E04-C12: Signing out removes the tokens from the keychain.
- E04-C13 [manual]: A real sign-in works and a message gets an answer.

## Out of scope
- Claude sign-in (T05).

## Notes
Only if T01 returns go.
