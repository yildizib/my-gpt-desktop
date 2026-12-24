---
id: T03
epic: E02
title: Chat view with streaming markdown
status: completed        # created | in_progress | blocked | completed
issue: 7
branch: feature/7/chat-view
pr: local (fast-forward into develop)
---
## Goal
A chat view where the answer appears while it streams, with markdown and code blocks rendering correctly even while incomplete.

## Acceptance criteria
- E02-C12: Text deltas from a stream are appended to the visible message in order.
- E02-C13: A code block that is still open (no closing fence yet) renders without breaking the rest of the message.
- E02-C14: A long chat (1000 messages) renders without mounting all messages at once (list is virtualized).
- E02-C15: The user can stop a stream; the partial answer is kept and saved.
- E02-C16 [manual]: Streaming feels smooth and the view stays scrolled to the newest text unless the user scrolls up.
- E02-C24: An empty chat shows prompt suggestions; choosing one sends it as the first message.
- E02-C25: Enter sends the message and Shift+Enter inserts a new line.

## Out of scope
- The unmask transformation of streamed text (E03).
- Attachments and images.

## Notes
- Candidate libraries: streamdown or react-markdown with shiki, and virtua; confirm in the ADR from E01.

## Follow-up
- #19: after Cmd+N the previous chat's message list stayed in the page above the empty-chat screen (two `.messages` blocks). Fixed by giving both branches of the empty/list switch their own key. Reproduced and verified in a headless browser with a mocked Tauri backend; there is no automated regression test because the project has no browser test setup.
- #20: the view kept being pulled back to the bottom while an answer streamed, so the user could not scroll up (E02-C16). Scrolling up by hand now stops the following at once. Found and covered by the new Playwright screen tests (`pnpm test:screen`, run by the epic gate as SCREEN_CMD); the new test fails without the fix. The Cmd+N test from #19 passes with and without its fix in headless Chromium, so it does not prove that fix.
