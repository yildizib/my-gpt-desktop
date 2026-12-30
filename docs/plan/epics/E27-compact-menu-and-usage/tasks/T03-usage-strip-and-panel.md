---
id: T03
epic: E27
title: Token use in the strip and the info panel
status: completed
issue: 181
branch: feature/181/usage-strip-and-panel
pr: 55
---
## Goal
The strip under the message box shows the last answer's sent and received tokens, and an ⓘ icon opens the details.

## Acceptance criteria
- E27-C5: The right end of the strip shows the last answer's ↑sent and ↓received tokens and an ⓘ icon; a chat without a report shows only the icon.
- E27-C6: The ⓘ panel shows the context fill against the model's limit with the compaction threshold, the estimate of the next request, the summary segments, the chat's totals (compactions apart), and the provider and model; an estimated fill is marked as such; Esc or a click outside closes it.

## Out of scope
- Prices.
