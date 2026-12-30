---
id: T03
epic: E26
title: /compact in the chat and the header cleanup
status: completed
issue: 174
branch: feature/174/compact-command
pr: 50
---
## Goal
`/compact` in the composer compacts the chat; the header no longer shows the token use or "Compact now".

## Acceptance criteria
- E26-C7: Sending `/compact` sends nothing to the model as a chat message, compacts the chat and shows the tokens before and after (since E27 on the summary card in the chat, not in a note).
- E26-C8: The text after `/compact` reaches the summary instruction of that run, masked like any outbound text; `/compact` while an answer streams is refused with a note.
- E26-C9: The chat header shows neither the token use nor "Compact now"; each active segment has a marker that opens its text.

## Notes
E25-C15 and E25-C16 (token use and "Compact now" in the header) are retired by the owner's decision of 2026-12-31 and replaced by E26-C7 to E26-C9.

## Out of scope
- Other slash commands.
