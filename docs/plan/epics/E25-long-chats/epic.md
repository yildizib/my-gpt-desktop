---
id: E25
title: Long chats stay fast and cheap (v0.2.7)
status: created        # created | in_progress | blocked | completed
issue: 165
---
## Goal
A chat with a very long history keeps the desktop responsive, and the history sent to the model is compacted so tokens are not wasted.

## Owner requests (2026-12-30)
- When the conversations in the file (the local database) get very big, the desktop stops responding.
- There must also be compaction, otherwise every request pays for the whole history again.

## What we know (to be confirmed by T01)
- The message list is already virtualized (`MessageList.tsx`, virtua), so the freeze is probably elsewhere: loading every message of a chat at once (`list_messages`), a store update on every streamed chunk that re-renders the whole list, Markdown parsing of big messages, or the whole history being built into every request.

## Order
T01 reproduce and measure, T02 fix the freezes, T03 context budget, T04 compaction, T05 compaction in the UI, then the v0.2.7 release (E24 T04) runs after this epic.

## Decisions (default; change only if the owner says so)
- Compaction summarizes the older part of a chat with the chat's own model and keeps the last messages word for word.
- The original messages stay in the database and on screen; only the request to the model uses the summary.
- Masking rules apply to the summary like to any outbound text.

## Out of scope
- Search across chats, export changes, new providers.
