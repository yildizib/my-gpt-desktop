# 0002: Store raw messages, mask at the outbound boundary

- Status: accepted
- Date: 2026-12-24
- Related issue: #

## Context
Security plugins mask sensitive values (emails, IPs, hostnames) before a request leaves the machine and restore them when the answer returns. We must decide whether the local database holds the raw or the masked text, because it affects readability, search, and how much sensitive data sits on disk.

## Options
1. Store raw text; apply masking only on the way out, re-masking the whole history on every request. Readable history and working search; raw data on disk (mitigated by optional database encryption).
2. Store masked text; unmask for display. Less sensitive data on disk, but history and search depend on the vault and two representations must be kept consistent.

## Decision
Store raw text. Masking is a property of the outbound request, not of storage. Mask tokens are deterministic per chat (the same value always maps to the same token, for example `<EMAIL_1>`), kept in a per-chat vault table that is deleted together with the chat. Each request stores an outbound snapshot (the masked payload) on the message so the UI can show "what the model saw". Database encryption (SQLCipher, key in the OS keychain) is an optional setting, off by default.

## Consequences
- The user always sees real values locally, and search works over real text.
- Every request re-masks the full history; the cost is small but must be tested.
- Raw data is on disk: tokens and API keys must still never be stored in this database, and the optional encryption must be easy to turn on.
- The vault and snapshot tables are added in the lifecycle epic (E03); the E02 schema must allow them through migrations.
