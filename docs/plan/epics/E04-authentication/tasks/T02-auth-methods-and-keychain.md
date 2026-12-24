---
id: T02
epic: E04
title: Auth methods and keychain storage
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A provider declares its auth methods and every secret is stored in the OS keychain.

## Acceptance criteria
- E04-C4: A provider declares a list of auth methods (`oauth`, `apiKey`) and the UI can read it.
- E04-C5: A secret saved to the keychain is read back unchanged.
- E04-C6: No token or key is written to the SQLite database or to logs.
- E04-C7: A keychain failure is reported as an error and never falls back to a file.

## Out of scope
- The sign-in flows (T03, T05).

## Notes
Rust `keyring` crate with the macOS Keychain backend (the app is macOS only).
