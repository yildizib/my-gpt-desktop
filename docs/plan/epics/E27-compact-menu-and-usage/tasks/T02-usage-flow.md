---
id: T02
epic: E27
title: The provider's token use reaches the store
status: completed
issue: 180
branch: feature/180/usage-flow
pr: 54
---
## Goal
The token use the provider reports is kept for every answer and every compaction.

## Acceptance criteria
- E27-C3: An answer's token use, summed over its tool rounds, is saved with the answer and becomes the chat's last use; an answer without a report saves none.
- E27-C4: A compaction saves a record with the message it follows, the tokens before and after, the summary text and the summed token use of its requests.

## Out of scope
- The strip and the panel (T03).
