---
id: T06
epic: E22
title: Windows and Linux listeners for screen lock and sleep
status: in_progress
issue: 158
branch: feature/158/os-lock-listeners
pr:
---
## Goal
The vault also locks itself on a screen lock or sleep on Windows and Linux, as it already does on macOS (T03).

## Acceptance criteria
- E22-C19: On Linux, the logind `PrepareForSleep` signal and the session `Lock` signal are turned into `Sleep` and `ScreenLocked` events (the mapping is unit tested without a real bus).
- E22-C20: On Windows, a session lock (`WTS_SESSION_LOCK`) and a suspend (`PBT_APMSUSPEND`) are turned into `ScreenLocked` and `Sleep` events (the mapping is unit tested without a real window).
- E22-C21 [manual]: On a real Windows and a real Linux desktop, a screen lock and a sleep lock the vault.
- E22-C23: The desktop app starts and shows its first screen (a real `pnpm tauri dev` run; found and fixed here: the app stayed blank because the unlock gate tried to replace Tauri's read-only `invoke`). The screen tests now freeze `invoke` as the real bridge does.
- E22-C24: A secret asked for while the vault is locked makes the core emit `vault-locked`, so the unlock screen comes back (this replaces the `invoke` patching).
- E22-C22: The new dependencies are target-specific, so the other systems do not build them, and `cargo audit` reports no vulnerability.

## Out of scope
- An idle timer.
- Desktops without logind (the app then keeps working; the vault locks only when asked).

## Notes
- Added after T03 because `keyring` was removed in T05 and with it `zbus` and `windows` left the tree: both must now be direct, target-specific dependencies.
- The listeners sit behind the `LockSource` trait in `src/lock_watch.rs`; `system_source()` picks one with `#[cfg(target_os)]`.
- Only macOS can be run on the development machine; the other two are checked by the CI build of the release and by the owner (E22-C21).

## Added 2026-12-30: smoke run of the desktop app
The owner reports that after `tauri dev` no window content appears (suspected after the vault or the large merge). Before the listeners are merged, the app is started for real (`pnpm tauri dev`), the cause is found, and a red test is written first if it is a bug (E22-C23, E22-C24)

Result: the cause was `watchForLockedVault` assigning to the read-only `__TAURI_INTERNALS__.invoke`; it is removed and the core now tells the window..
