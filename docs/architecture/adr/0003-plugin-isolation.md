# 0003: Plugins run in Web Workers with declared permissions

- Status: superseded by ADR 0006 (2026-12-25)
- Date: 2026-12-24
- Related issue: #

## Context
Plugins (masking, SSH, MCP, audit log) must be written in TypeScript, extend the chat lifecycle and add tools, yet they handle sensitive data and can run commands. A plugin must not be able to read files, call the network or touch the vault unless the user allowed it.

## Options
1. Web Worker per plugin, no direct system access; every capability goes through permission-checked Rust commands exposed by the SDK. Lightweight, fits the webview, and the permission list is explicit.
2. Separate Node or Bun sidecar process per plugin. Stronger isolation and full Node APIs, but a heavier runtime and a larger attack surface.
3. Plugins run in the main webview context. Simplest, but no isolation at all.

## Decision
Option 1. Each plugin ships a manifest with `id`, `version`, `permissions` (for example `net:host`, `fs:path`, `ssh`, `vault`, `ui:sidebar`), `critical` and `priority`. The loader reads plugins from `~/.app/plugins/<id>`. A hook of a plugin marked `critical` that fails blocks the request (fail-closed). Hooks are of three kinds: transform (chained by priority), gate (allow or deny) and observe (read-only, parallel).

## Consequences
- Plugins cannot do anything the manifest did not declare, and the user can see the permission list before enabling.
- Tools that need real processes (SSH, MCP stdio) run in Rust on the plugin's behalf, behind permission checks and user approval.
- Plugin distribution is by folder only in v1; a registry or install-from-URL comes later.
- Revisit if Worker limits (no Node APIs, message-passing cost on streamed chunks) make a plugin class impractical.
