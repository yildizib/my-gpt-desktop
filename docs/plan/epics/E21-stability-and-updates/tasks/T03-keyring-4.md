---
id: T03
epic: E21
title: Upgrade keyring to version 4 and remove the scan exceptions
status: done
issue: 141
branch: feature/141/keyring-4
pr: 19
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

## Result
`keyring` 3 became 4.2.0 (one `keyring = "4"` line instead of three per-system lines; keyring 4 picks Keychain, Credential Manager or the Secret Service by itself). On Linux it now uses the `zbus` store, so `zbus` 5.19.2 is compiled and the three advisory exceptions in `audit.toml` are gone; `cargo audit` exits 0 and only prints unmaintained-crate warnings (`ttf-parser`, `zbus_names`, `zvariant`, `zvariant_derive`, `field-offset` yanked), which do not fail the scan. macOS: an entry written by keyring 3 (service `app.mygpt.desktop`) was read, replaced and removed by keyring 4 in the real keychain (E21-C7, also as a gate test with a throwaway account). Windows and Linux cannot be tried on this Mac: both stores keep service and account as before according to the store sources, and the release build proves that they compile. E21-C8 stays a manual check after the update from v0.2.4.
