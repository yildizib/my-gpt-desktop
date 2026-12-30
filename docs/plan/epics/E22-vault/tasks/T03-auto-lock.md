---
id: T03
epic: E22
title: Lock the vault on screen lock and sleep
status: completed
issue: 150
branch: feature/150/auto-lock
pr: 27
---
## Goal
The vault locks itself when the screen locks or the computer sleeps.

## Acceptance criteria
- E22-C10: Screen lock locks the vault and the UI receives a `vault-locked` event.
- E22-C11: Sleep locks the vault the same way.
- E22-C12 [manual]: On macOS the lock happens on a real screen lock and sleep.

## Out of scope
- An idle timer.

## Notes
- `src/lock_watch.rs` calls `vault.lock()`. Only the macOS listener (objc2) is written here; the Windows and Linux listeners are T06. The event source is behind a small trait so the lock rule is unit tested without a real screen lock.
