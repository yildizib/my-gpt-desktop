---
id: T02
epic: E25
title: Fix the freezes in big chats
status: completed
issue: 167
branch: feature/167/fix-the-freezes
pr:
---
## Goal
Big chats open fast and stay responsive while an answer streams.

## Acceptance criteria
- Dropped on 2026-12-30: paging the loaded messages (its criterion was removed, as in E04). Reading 2000 messages takes about 3 ms in the core (T01), and the model must still get the whole history. Long histories are handled by compaction (T03 to T05).
- E25-C5: Sending in a long chat does not freeze the screen: a streamed chunk re-renders only the message that grows, the masked history is cached per message (and masked again when the vault or the rules change), and masking gives the screen a turn every 25 messages.
- E25-C6: A very long answer (over 20 000 characters) is shown clipped with "Show all"; copying it still gives the whole text.
- E25-C7: The E25-C3 budget is green on the fixture (open under 1 s, no frame gap over 100 ms).

## Notes
Measured with the T01 fixture: the send moment froze the screen for 117 to 167 ms because the whole history was masked again on every request (about 230 ms of work for 2000 messages). With the cache and the yield it is about 33 ms; streaming itself is 17 ms. The first request in a chat that was never masked still masks everything once.

## Out of scope
- Compaction (T03 to T05).
