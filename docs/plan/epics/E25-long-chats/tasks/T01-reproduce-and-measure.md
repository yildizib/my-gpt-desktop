---
id: T01
epic: E25
title: Reproduce and measure the freeze
status: in_progress
issue: 166
branch: feature/166/reproduce-and-measure
pr:
---
## Goal
A repeatable big-chat fixture and measurements that show where the time goes, so T02 fixes the real cause.

## Acceptance criteria
- E25-C1: A test helper builds a chat with 2000 messages (some of 50 KB) in the database and in the screen-test mock.
- E25-C2: Opening that chat, streaming one answer into it, and sending a message are each timed; the numbers are written to `docs/logs/` and name the slowest step.
- E25-C3: A red test fixes a budget (opening under 1 s, one streamed chunk under 50 ms on the fixture) that T02 must turn green.

## Out of scope
- The fix itself (T02).

## Findings (2026-12-30)
Fixture: 2000 messages, every 50th about 50 KB (`tests/fixtures/big-chat.ts`). Numbers are in `docs/logs/e25-big-chat.json` (screen test with the mocked core, so no IPC cost) and the core read is timed by the ignored Rust test `E25_C2_reading_a_big_chat_is_timed`.

- Core read of the chat (`list_messages`): about 3 ms. The database is not the problem.
- Screen, mocked core: open 430 ms, send to first streamed text 167 ms, longest frame gap while streaming 117 ms (the budget is 100 ms, so E25-C3 is red by a small margin).
- So these numbers do not reproduce a hang. The remaining suspects, which T02 must measure with real data first: the IPC copy of every message in a real database, the send path over the whole history (sensitive check, masking, outbound snapshot, token or title work), and the owner's real chat sizes. T02 starts by asking for or building a bigger fixture (for example 20 000 messages, or 5 MB messages) and finds the point where the screen stops responding.
