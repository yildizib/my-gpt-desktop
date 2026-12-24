# Project profile

Fill this in for every new project. It belongs to the project: `/devflow update` never overwrites it. `AGENTS.md` points here, and the assistant reads the provider (`gh` or `glab`) and the commands from it.

```
Project: my-gpt-desktop (lightweight desktop chat client; ChatGPT and Claude via OAuth, plugin-based extensions)
Language and tools: Rust (Tauri v2 core) + TypeScript (React, Vite, Zustand, Tailwind, shadcn/ui); SQLite storage; plugin SDK in TypeScript
Repo provider (GitHub: gh CLI | GitLab: glab): GitHub (gh CLI); no remote created yet
Mobile project (yes/no): no (macOS desktop only; Windows, Linux and mobile are out of scope)
Risk level (low/medium/high): high (handles OAuth tokens and masked user data)
Maximum epic duration: 2 weeks
Critical core (tested on every change): TODO (candidates: chat lifecycle pipeline, mask vault and stream unmasker, auth/token storage)
Setup command (installs dependencies; full QA runs it first, SETUP_CMD): not set (no code yet)
Static check command: not set (no code yet)
Format command: not set (no code yet)
Method to find affected modules (dependency graph): not set (no code yet)
Build command for affected modules: not set (no code yet)
Targeted test command: not set (no code yet)
Quick layer command (.devflow/scripts/quick.sh, reads qa.conf): not set (no code yet)
Contract test command: not set (no code yet)
Full QA command (.devflow/scripts/full_qa.sh --freeze <epic>): not set (no code yet)
Secret scan command: not set
Dependency scan command: not set
Smoke test scenario: TODO
Definition of done for the first release (N scenarios): TODO
```

## Decisions so far (from brainstorm, 2026-12-24)

- Shell: Tauri v2, macOS first.
- Frontend: React + Vite + TypeScript.
- Storage: SQLite, raw data stored locally (optional SQLCipher); tokens in the OS keychain.
- Data model: Project (optional) > Chat > Message; grouping by project, pin and tag.
- Auth: `Provider.auth` is a list of methods (OAuth primary, API key as fallback). OpenAI OAuth first; Claude OAuth is experimental until its terms are verified.
- Chat lifecycle: hook pipeline with a mask vault, buffered stream unmasker, fail-closed critical plugins and an outbound snapshot.
- Plugins: TypeScript, Web Worker isolation, manifest with permissions. First plugins: pii-masker, ssh, mcp, audit-log.
