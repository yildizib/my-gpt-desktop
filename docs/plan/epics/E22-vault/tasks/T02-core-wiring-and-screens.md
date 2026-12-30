---
id: T02
epic: E22
title: Wire the core to the vault and add create and unlock screens
status: completed
issue: 149
branch: feature/149/vault-wiring
pr: 26
---
## Goal
`SecretStore` is backed by one shared vault, and the user creates or unlocks it at start.

## Acceptance criteria
- E22-C7: SSH, MCP, OAuth, Google OAuth and providers read and write secrets only through `SecretStore`; none touches the vault file directly.
- E22-C8: On first start a create screen asks for a password and shows the recovery key once; on later starts an unlock screen asks for the password (or the recovery key).
- E22-C9: While the vault is locked, a secret read shows the unlock screen instead of a raw error.

## Out of scope
- Automatic lock (T03), Vault settings tab (T04), removing `keyring` (T05).

## Notes
- `lib.rs` builds one `Arc<VaultStore>` in place of `Arc::new(secrets::Keychain)`; new `vault_*` commands in `commands.rs`.
