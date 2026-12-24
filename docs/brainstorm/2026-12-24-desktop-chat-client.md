---
title: Lightweight desktop chat client (Tauri v2) with OAuth, plugins and a maskable chat lifecycle
status: planned        # open | planned | dropped
epics: E01, E02, E03, E04, E05, E06
---
## Question
Build a lightweight Tauri v2 desktop app where the user talks to ChatGPT and Claude through their own accounts (OAuth first, API key as fallback). The core is a plain chat app, like the ChatGPT app. Everything beyond chat (SSH, MCP, security tooling) comes from TypeScript plugins. A key requirement is a well-defined chat lifecycle, so that a security plugin can mask sensitive data before it leaves the machine and restore the real values when the answer comes back.

Who for: the developer themselves first. Why now: a single client for both providers with data masking is not available in existing apps.

## What we know
- Shell: Tauri v2, **macOS desktop only** (decided 2026-12-24; Windows, Linux and mobile are out of scope, so no platform abstraction layer is needed).
- Sidebar: New chat, search, Projects (expandable, with their chats), standalone Chats, Settings at the bottom.
- Chats may be standalone or inside a project. Grouping uses project + pin + tag only (no nested folders).
- Settings v1: OpenAI OAuth, OpenAI API key, Claude OAuth, Claude API key. OAuth is primary.
- Risk: OpenAI accepts ChatGPT sign-in for third-party tools (Codex flow). Anthropic restricts or may restrict subscription OAuth outside its own tools. This must be verified before any Claude OAuth work (account risk).
- Tokens go to the OS keychain, never to the database.
- Tauri uses the system WebView, so framework size matters little; ecosystem for chat UI matters more.

## Ideas
### Frontend
- Option A: React + Vite + TypeScript, Zustand, Tailwind + shadcn/ui, streamdown or react-markdown + shiki, virtua. For: largest chat-UI ecosystem, strong streaming-markdown support, best AI-assisted coding quality. Against: heavier runtime (minor in Tauri).
- Option B: Svelte 5. For: less boilerplate, fine-grained reactivity. Against: smaller chat-UI ecosystem, newer runes syntax.
- **Chosen: A.** The plugin SDK and lifecycle engine stay framework-independent plain TypeScript.

### Storage
- Option A: store raw data locally, mask only at the outbound boundary (re-mask the full history on every request). For: readable history, search works, simple. Against: raw data on disk (mitigate with optional SQLCipher, key in keychain).
- Option B: store masked data. For: nothing sensitive on disk. Against: unreadable history, two representations to manage.
- **Chosen: A.** The vault (mask to value mapping) is per chat, in its own table, and is deleted with the chat.

### Auth
- Providers expose `auth: AuthMethod[]` (`oauth` | `apiKey`).
- Order: OpenAI OAuth, Claude API key, Claude OAuth (experimental, off by default if the terms forbid it).
- OAuth callback: localhost loopback (`127.0.0.1:<random port>`), simpler to test than a deep link and needs no app-registration step.

### Chat lifecycle (the core design)
Turn pipeline:
1. `turn:start` user sent (raw text and attachments)
2. `input:transform` masking of user input
3. `context:build` history, project instructions and tool list assembled
4. `request:before` final outbound payload: last audit, may block
5. `provider:call` OpenAI or Claude, streaming
6. `stream:chunk` per chunk, streaming unmask
7. `tool:before` model tool call: arguments are unmasked before execution
8. `tool:after` tool result is masked again and returned to the model (loops to 5)
9. `response:complete` full answer
10. `render:transform` what is shown on screen (real values)
11. `turn:persist` write to the database
12. `turn:end`

Extra gate: `attachment:transform`. Images cannot be masked, so with a masker active a warning or block applies.

Hook kinds: transform (chained in order), gate (allow or deny), observe (read-only, parallel).

Masking design rules:
- Deterministic tokens per chat (`<EMAIL_1>`, `<IP_3>`): the same value always maps to the same mask.
- A vault per chat with `mask`, `maskAll`, `unmask`, `unmaskDeep`.
- A buffered stream unmasker in the core, because a mask can be split across chunks (`<EMA` + `IL_1>`). Plugins do not reimplement it.
- Tool calls: unmask arguments before running, mask the output before returning it to the model.
- Fail-closed: a plugin marked `critical` that errors blocks the request.
- Plugin `priority`: maskers first, loggers last.
- `outboundSnapshot`: the payload captured at `request:before` is stored on the message (already masked, so no extra leak). The UI offers a "what the model received" view per message, and highlights masked values in the chat.

### Plugins
- TypeScript, `@app/plugin-sdk` with `definePlugin`, types and hooks.
- Runs in a Web Worker with capability-based isolation; no direct filesystem or network. It calls permission-checked Rust commands through the SDK.
- Manifest: `id`, `version`, `permissions` (`net:host`, `fs:path`, `ssh`, `vault`, `ui:sidebar`), `critical`, `priority`.
- Install from a folder (`~/.app/plugins/<id>`) first; registry or URL install later.
- First plugins: `pii-masker` (reference implementation of the lifecycle), `ssh` (tool, asks for approval), `mcp` (MCP servers as tools), `audit-log` (local record of outbound payloads).
- SSH and MCP both fit one `ToolRegistry` interface.

### Provider layer
```ts
interface Provider {
  id: string;
  auth: AuthMethod[];
  listModels(): Promise<Model[]>;
  stream(req: NormalizedRequest): AsyncIterable<NormalizedEvent>;
}
```
Events are normalized (`text_delta`, `tool_call`, `usage`, `done`) so the lifecycle is provider-independent.

### Data model
Project (optional) > Chat > Message. `Chat.projectId` is nullable. A project carries shared instructions, a default model, and its plugins and config. Messages are a flat list in v1 (no branching).

### Attachments
v1: text and images only. PDF and file reading come later as a plugin that extracts text and sends it through the normal, maskable text path.

## Open questions
- [ ] Verify the current terms and technical feasibility of OpenAI OAuth (ChatGPT sign-in) and Claude OAuth for third-party apps.
- [ ] Message branching (regenerate tree): v1 or later? Current lean: later.
- [ ] Plugin distribution: folder install enough, or a simple install-from-URL in v1?
- [ ] App name and plugin SDK package name.
- [ ] Encrypt the database by default (SQLCipher) or keep it optional?
- [ ] Repo provider (GitHub or GitLab) and risk level for the project profile.

## Sketch
Direction: Tauri v2 + React shell with a thin Rust core (keychain, SQLite, HTTP and stream proxy, OAuth loopback, permission checks), a framework-independent lifecycle engine and plugin SDK in TypeScript, and security, SSH and MCP delivered as plugins.

Rough cut into work (not yet epics; nothing is implemented from this draft):
- Epic: Application skeleton and chat core
  - sub-task: Tauri v2 + React + Vite scaffold, quality commands in `qa.conf`
  - sub-task: SQLite schema (projects, chats, messages, vault, outbound snapshots)
  - sub-task: sidebar, chat view, streaming markdown rendering
  - sub-task: one provider with API key (fast end-to-end check)
- Epic: Authentication
  - sub-task: auth-method abstraction and keychain storage
  - sub-task: OpenAI OAuth with loopback callback
  - sub-task: Claude API key, then Claude OAuth (experimental, after terms check)
- Epic: Lifecycle engine
  - sub-task: hook pipeline with transform, gate and observe kinds
  - sub-task: mask vault and buffered stream unmasker
  - sub-task: outbound snapshot and "what the model received" view
  - sub-task: tool-call unmask and mask loop
- Epic: Plugin runtime
  - sub-task: manifest, permissions and Worker isolation
  - sub-task: plugin SDK package and reference `pii-masker`
- Epic: Tool plugins
  - sub-task: `ssh` plugin
  - sub-task: `mcp` plugin
  - sub-task: `audit-log` plugin

## Outcome
Planned as epics E01 to E06 in `docs/plan/epics/` (E01 and E02 with sub-tasks and criteria; E03 to E06 at epic level until their turn).

Answers to the open questions, as agreed on 2026-12-24:
- Repo provider: GitHub. Project risk level: high. Maximum epic duration: 2 weeks.
- Message branching: not in v1.
- Plugin distribution: install from a folder only in v1.
- Database encryption (SQLCipher): optional setting, off by default.
- App and SDK package names: decided later, not blocking.
- OAuth terms: researched as the first sub-task of E04 (T01); its result may change Claude OAuth (T05).

A clickable UI prototype for the main screens is in `docs/wireframes/index.html`.
