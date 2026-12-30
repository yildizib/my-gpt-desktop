---
id: T05
epic: E22
title: Remove keyring and the Keychain store
status: completed
issue: 152
branch: feature/152/remove-keyring
pr: 29
---
## Goal
Nothing in the app uses the OS keychain any more.

## Acceptance criteria
- E22-C16: `keyring` and `secrets::Keychain` are gone from `Cargo.toml`, `Cargo.lock` and the source; the dependency scan is green.
- E22-C17: `tests/quick/cross-platform.test.ts` E11_C1 is updated to the new state.
- E22-C18 [manual]: After an update to a newer build, macOS shows no keychain prompt.

## Out of scope
- Anything that reads old keychain entries.

## Notes
- The keychain tests (E21-C7 and its gate test) are removed because the feature is gone. The PR says so openly; no other test is loosened.
