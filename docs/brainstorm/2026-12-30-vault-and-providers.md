---
title: Own encrypted vault instead of the OS keychain, and one Providers screen
status: planned
epics: E22, E23
---
## Question
macOS asks for a password for every keychain item after each update, because the app is ad-hoc signed and no signing is planned. Each secret (API key, OAuth tokens, SSH passwords, MCP secrets) is a separate keychain item, so one update means a long series of prompts. At the same time the connection settings are scattered: a Connections tab with cards, a separate Ollama tab, and Gemini and Claude hidden.

## What we know
- v0.2.5 moved to `keyring` 4. It fixes the audit exceptions, but it does not change how macOS treats an unsigned program: `codesign -dv` shows `Signature=adhoc` and no `TeamIdentifier`.
- All secrets go through `SecretStore` in `src-tauri/src/secrets.rs`; `lib.rs` builds one `Keychain` and shares it. SSH, MCP, OAuth, Google OAuth and the providers only use that trait.
- Owner decisions (2026-12-30): no keychain, Credential Manager or Secret Service at all, `keyring` leaves; the vault is a separate Rust crate in the core; one master password at start; screen lock and sleep lock it; a recovery key exists; old keychain entries are not migrated (entered again); macOS, Windows and Linux.
- Owner decisions for the screen: one Providers tab with an Add menu (OpenAI OAuth, OpenAI API, Gemini OAuth, Claude API, Ollama API), edit, delete and test per row; Ollama becomes a provider and the masking model is chosen in the Masking tab from its models; test = fetch the model list (no cost); the chat model picker is grouped by provider.

## Ideas
- Option A: keep the OS keychain and sign the app. Needs an Apple Developer account; the owner does not plan signing.
- Option B: one keychain item that holds all secrets. Fewer prompts (one per update), but still one per update, and the item is still tied to the unsigned program.
- Option C (chosen): own encrypted file `vault.bin`, opened once with a master password, with a recovery key. No prompt after an update, same behaviour on all three systems, and no dependency on how each OS treats unsigned programs. Cost: we own the crypto format and the lost-password case.

## Open questions
- [x] Migration of old keychain entries: no, enter again (owner).
- [x] Several records per provider kind: no, at most one per kind (assistant proposal, accepted with the plan).
- [ ] Whether E23 fits into v0.2.6 or slips to v0.2.7 (owner decides when E22 is done).

## Sketch
- E22 Vault: a pure Rust crate `src-tauri/crates/vault` (create, unlock, unlock with recovery key, lock, get, set, delete, change password, new recovery key, reset), wired in behind `SecretStore`, automatic lock on screen lock and sleep, a Vault settings tab, and removal of `keyring`.
- E23 Providers: one Providers tab, Masking tab takes over the local model settings, grouped model picker, release v0.2.6.

## Outcome
Planned as E22 (Vault) and E23 (Providers) for v0.2.6. Decision record: ADR 0008.
