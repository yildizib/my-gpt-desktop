---
id: T04
epic: E22
title: Vault tab in Settings
status: completed
issue: 151
branch: feature/151/vault-tab
pr: 28
---
## Goal
The user manages the vault from Settings.

## Acceptance criteria
- E22-C13: The Vault tab can lock now, change the password and create a new recovery key (showing it once).
- E22-C14: Reset asks for confirmation, deletes the vault and all secrets in it, and returns to the create screen.
- E22-C15: The tab says that old keychain entries are not used and can be deleted in the system's own tool.

## Out of scope
- Deleting the old keychain entries for the user.
