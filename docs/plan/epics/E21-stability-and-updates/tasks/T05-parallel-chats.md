---
id: T05
epic: E21
title: Answers in several chats at the same time
status: in_progress
issue: 143
branch: feature/143/parallel-chats
pr:
---
## Goal
While one chat is being answered, the user works in any other chat as if it were the only one.

## Acceptance criteria
- E21-C11: While chat A is being answered, chat B shows "Send", a message sent there is answered, and both answers arrive complete and are saved in their own chat, whichever ends first.
- E21-C12: "Stop" ends only the answer of the open chat. A failed answer or a deleted chat does not touch the others either, and the error names its chat.
- E21-C13: Tool approvals of several chats wait in line. Each dialog names its chat, an answer counts only for its own call, and the end of one chat neither approves nor denies a call of another.
- E21-C14: The check of attached files belongs to its chat: checking, cancelling or refusing files in one chat changes nothing in another.
- E21-C15: The sidebar shows which chats are being answered and which one waits for an approval.
- E21-C16: One chat still sends one message at a time; a double click or Enter pressed twice sends once.
- E21-C17: Two chats that need the same MCP server for the first time at once start it only once.
- E21-C18 [manual]: In the installed app, three chats are answered at the same time with a real account, one of them with a tool, and the app stays quick to use.

## Out of scope
- Going on with answers after the app was closed.
- A limit on the number of parallel answers, or a queue; a provider's rate limit is shown as that chat's error.
- Several answers at once inside one chat.

## Notes
Cause (read on 2026-12-30): `src/store/app-store.ts` keeps one `streamingChatId` and one `streamController` for the whole app; `sendMessage` returns when any chat is being answered, and `ChatView` shows "Stop" for `streamingChatId !== null`. `stopStreaming` therefore stops the other chat's answer.

What is already safe in the Rust core: `Streams` keeps a cancel flag per stream id, `stream_reply` runs on its own blocking thread, the ChatGPT token refresh is behind `REFRESH_LOCK`, and the mask vault is kept per chat.

What has to change:
- Store: the running answers become a record per chat (its `AbortController` and state) in place of the two single values. `stopStreaming(chatId)`.
- `pendingApproval` / `resolveApproval` are single: a second call would overwrite the first, and `settleApproval(false)` at the end of any answer would deny another chat's call. They become a queue of entries with the chat's id; an ending chat removes only its own.
- `pendingReview`, `reviewDecision`, `reviewScan` and `attachmentErrors` get the chat's id as well.
- `run()` clears the shared `error` after any success, so chat B could hide the error of chat A; the error of an answer is kept with its chat.
- `loadMessages` skips a chat that is being answered: it must look at that chat only.
- `src-tauri/src/mcp.rs`, `ensure_connected`: two first calls can both open the same server. Let one open it and the other wait, without blocking servers that are already open.

Tests first: `tests/quick/parallel-chats.test.ts` with a fake streamer whose answers are released by hand in a chosen order (C11 to C14, C16), `tests/screen/parallel-chats.spec.ts` (C11 to C13, C15), a Rust test for C17. Existing tests of streaming, approvals and file checks stay; only names that change with the store are adapted.
