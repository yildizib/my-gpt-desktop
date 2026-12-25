# 0006: No plugin system; SSH and MCP are built-in tools

- Status: accepted (2026-12-25, owner's decision)
- Date: 2026-12-25
- Related issue: #55
- Supersedes: ADR 0003

## Context
ADR 0003 planned a plugin system (Web Worker isolation, manifests, an SDK, a Plugins tab) so that masking, SSH, MCP and an audit log could be plugins. Since then the built-in masker with editable rules (E09) and the local model helper (E08) cover masking. The app has one user, and the plugin system would be a large piece of work that nothing else needs.

## Decision
- There is no plugin system. E05 is cancelled.
- The tools the model can call are built into the app: an `ssh` tool and an MCP client, behind one tool registry in the app.
- The safety that the plugin system was meant to give comes from the tools themselves: each call needs the user's approval, SSH works only for hosts the user listed, MCP servers are only those the user added, and the Rust core runs everything (the web view starts no process and opens no connection).
- The `audit-log` idea is dropped; it can come back as its own small task.

## Consequences
- The hook pipeline of E03 stays as the internal structure of the chat lifecycle; it is just not open to third-party code.
- The empty Plugins tab in Settings is replaced by a Tools tab (E06).
- If a plugin system is wanted later, ADR 0003 describes a design to start from.
