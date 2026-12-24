---
id: T04
epic: E02
title: First provider with API key
status: completed        # created | in_progress | blocked | completed
issue: 8
branch: feature/8/openai-provider
pr: local (fast-forward into develop)
---
## Goal
Define the normalized provider interface and implement one provider with an API key, so a real conversation works end to end before OAuth exists.

## Acceptance criteria
- E02-C17: The provider interface exposes model listing and a stream that yields normalized events (`text_delta`, `tool_call`, `usage`, `done`).
- E02-C18: A provider response is converted to normalized events by a unit test against recorded provider output (no network).
- E02-C19: The API key is stored in the OS keychain and is not present in the database or in logs.
- E02-C20: A failed request (bad key, network error) shows an error in the chat and does not crash the app.
- E02-C21 [manual]: A real message to the provider returns a streamed answer in the chat view.
- E02-C26: The model chosen in the chat header is saved on the chat and used for the next message.

## Out of scope
- OAuth (E04) and the second provider.
- Tool calls beyond the normalized event type.

## Notes
- Which provider goes first (OpenAI or Anthropic) is decided in the ADR; the interface must not depend on it.
- Streaming must go through the Rust core so keys never reach the webview unprotected.
