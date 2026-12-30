---
id: T01
epic: E22
title: Vault crate with unit tests
status: completed
issue: 148
branch: feature/148/vault-crate
pr: 25
---
## Goal
A pure Rust crate `src-tauri/crates/vault` (Cargo workspace member, no Tauri) that stores `account -> secret` in an encrypted file.

## Acceptance criteria
- E22-C1: The right password opens the vault and returns the stored secrets; a wrong password does not.
- E22-C2: The recovery key opens the vault and lets the user set a new password; the old password then stops working.
- E22-C3: The file contains no secret and no account name in plain text.
- E22-C4: One flipped byte anywhere in the file gives an error, not a crash or wrong data.
- E22-C5: A write that stops halfway leaves the old vault readable (atomic write).
- E22-C6: A locked vault returns "vault is locked" for `get`, `set` and `delete`.

## Out of scope
- Tauri commands, screens, lock listeners (T02, T03).

## Notes
- API: create, unlock, unlock_with_recovery, lock, is_unlocked, get, set, delete, change_password, new_recovery_key, reset.
- File `vault.bin`: version, Argon2id (m=64 MiB, t=3, p=1) and salt, data key wrapped by password and by recovery key, then the map of secrets encrypted with the AEAD cipher from ADR 0008. Atomic write: temp file, fsync, rename. `Zeroizing` for keys and secrets.
- New crates: `argon2`, `chacha20poly1305`, `zeroize`. Run `cargo audit` after adding them.
