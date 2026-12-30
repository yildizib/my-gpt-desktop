---
id: E22
title: Own encrypted vault in a core crate replaces the OS keychain (v0.2.6)
status: created        # created | in_progress | blocked | completed
issue: 147
---
## Goal
Secrets live in our own encrypted vault, opened once with a master password, so macOS (and the other systems) never ask again after an update. The vault is a separate crate in the core; SSH, MCP, OAuth and providers only get secrets through the core. Decision record: ADR 0008.

## Owner decisions (2026-12-30)
- No keychain, Credential Manager or Secret Service; `keyring` is removed.
- Master password asked once at start; screen lock and sleep lock the vault; a recovery key exists.
- Old keychain entries are not migrated; they are entered again.
- macOS, Windows and Linux.

## Order
T01 vault crate, T02 core wiring and screens, T03 auto lock, T04 Vault settings tab, T05 remove `keyring`, T06 Windows and Linux lock listeners (added 2026-12-30 by the owner; part of v0.2.6). Starts after v0.2.5 and the E21 closing. Code starts only when the owner says so.

## Urgent items carried alongside (2026-12-30)
- v0.2.5 Mac builds were cancelled by the runner queue and rerun (run 52799178899): when both `.dmg` files are on the release, tell the owner. The owner installs 0.2.5 and does the manual checks E21-C5, C8, C10, C18, C24 and E20-C22.
- After those checks: `verify.py approve`, `verify.py close E20` and `E21`, and the two closing PRs (the modified E21 evidence files wait in the working tree).
- These do not block E22 code, which starts now on the owner's go (2026-12-30).

## Out of scope
- Migrating old keychain entries.
- Signing the app.
- Biometric unlock, cloud sync, sharing a vault between devices.

## Risks
- If the password and the recovery key are both lost, the secrets cannot be recovered; the user enters them again (reset).
