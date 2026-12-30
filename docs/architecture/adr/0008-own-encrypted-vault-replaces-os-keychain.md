# 0008: Own encrypted vault in a core crate replaces the OS keychain

- Status: proposed
- Date: 2026-12-30
- Related issue: #146

## Context
The app is ad-hoc signed and will not be signed with a developer certificate. After every update macOS asks for a password once per keychain item, and each secret is its own item. Windows and Linux behave differently again. The secrets (API keys, OAuth tokens, SSH and MCP secrets) are all read through `SecretStore`.

## Options
1. Keep the OS keychain and sign the app: no own crypto, but needs a paid developer account the owner does not plan to have.
2. Keep the keychain, store all secrets in one item: one prompt per update instead of many, still tied to the unsigned program.
3. Own encrypted vault file opened with a master password: no OS prompts, same on all systems; we own the format, the lock rules and the lost-password case.

## Decision
Option 3. A new crate `src-tauri/crates/vault` (pure Rust, no Tauri) keeps all secrets in `<app_data>/vault.bin`. The file has a header (version, Argon2id with m=64 MiB, t=3, p=1, salt), a random data key wrapped twice (by the password key and by a recovery key) and an XChaCha20-Poly1305 encrypted map of account to secret. Writes are atomic (temp file, fsync, rename); keys and secrets live in `Zeroizing` memory. The core exposes the vault only through `SecretStore`. The vault locks on screen lock and sleep; a locked vault answers "vault is locked" and the UI shows the unlock screen. `keyring` is removed. Old keychain entries are not migrated; the user enters them again. At most one record per provider kind keeps account names as they are today.

## Consequences
- No keychain prompt after an update, and one behaviour on macOS, Windows and Linux.
- If both the password and the recovery key are lost, the secrets cannot be recovered and are entered again; the Vault tab offers a reset.
- We now own a file format: it carries a version number, and changes need a migration step. The vault crate gets its own tests for wrong password, corrupted bytes, half writes and plaintext leaks.
- The keychain tests (E21-C7, the keychain gate test) are removed together with the feature; the PR that does this says so.
- Revisit if the app is ever signed, or if a reviewed vault library appears that fits these rules.
