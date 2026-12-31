---
id: T01
epic: E27
title: Core token use, compaction records and usage totals
status: completed
issue: 179
branch: feature/179/core-usage-and-compactions
pr: 53
---
## Goal
The core keeps the provider's token use of an answer and a record of each compaction, and gives a chat's usage totals without reading its messages.

## Acceptance criteria
- E27-C1: An answer's sent and received tokens are saved on its message, and a chat's totals (answers and compactions apart) and last answer's use come from one query; another chat's use is not counted, and deleting a chat removes its records.
- E27-C2: A compaction record keeps the message it follows, the tokens before and after, the summary text and the request's token use; the records of a chat are listed in order from a given message on.

## Out of scope
- Showing any of it (T03, T05).
