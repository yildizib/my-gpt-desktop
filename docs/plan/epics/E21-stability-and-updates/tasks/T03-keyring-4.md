---
id: T03
epic: E21
title: Upgrade keyring to version 4 and remove the scan exceptions
status: created
issue: 141
branch: feature/141/keyring-4
pr:
---
## Goal
The security exceptions are gone, and nobody has to enter a key or password again.

## Acceptance criteria
- E21-C6: `audit.toml` ignores no advisory, `Cargo.lock` has no `zbus` below 5.19.2, and the dependency scan is green.
- E21-C7: A secret written with `keyring` 3 is read, replaced and removed with `keyring` 4 (real keychain on this Mac, test account only).
- E21-C8 [manual]: After the update from v0.2.4, the saved API key, account login and SSH password still work without entering them again.

## Out of scope
- Changing the service name, the accounts or what is saved.

## Notes
- Only `src-tauri/src/secrets.rs` uses `keyring`; `SecretStore` stays as it is.
- C7 touches the real keychain. Like the existing round-trip test it is ignored by default, and a gate test runs it on macOS with its own throwaway account.
- Windows and Linux: compare in the source of both versions how service and account become the entry's name. They cannot be tried on this Mac; the release build only proves that they compile. If the names differ, read the old entry as a fallback, or stop and ask.
- Linux today uses `sync-secret-service` (libdbus). Version 4 by default uses `zbus`, which would then be compiled; `dbus-secret-service-keyring-store` keeps today's way. Choose by which one reads the old entries and has no open advisory.
- If old entries cannot be kept, stop: v0.2.5 ships without this task and the exceptions stay.
