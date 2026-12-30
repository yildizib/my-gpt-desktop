---
id: T05
epic: E27
title: The "Compacting" line and the summary card
status: completed
issue: 183
branch: feature/183/compacting-line-and-card
pr: 57
---
## Goal
A compaction shows its progress at the end of the chat and leaves a summary card there.

## Acceptance criteria
- E27-C9: While a chat compacts, its last line reads "Compacting…" with a percentage that grows as the summary arrives (an estimate against the summary's length cap, "Merging summaries…" for a roll-up); Stop ends it and saves nothing (a stop during the roll-up keeps the new level-0 segment, as a failed roll-up does).
- E27-C10: When it is done, a card after that line shows the tokens before and after and the summary text, as if it had been sent; it is still there after the chat is opened again, it is never sent to the model, and an automatic compaction on send shows the same.
- E27-C11 [manual]: The owner compacts a real chat from the "+" menu and with "/", sees the percentage move and the card, and checks the token numbers against the provider.

## Out of scope
- Editing or deleting a card.
