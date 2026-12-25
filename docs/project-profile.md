# Project profile

Fill this in for every new project. It belongs to the project: `/devflow update` never overwrites it. `AGENTS.md` points here, and the assistant reads the provider (`gh` or `glab`) and the commands from it.

```
Project: my-gpt-desktop (lightweight desktop chat client for ChatGPT; masks private data before it leaves the machine; built-in SSH and MCP tools)
Language and tools: Rust (Tauri v2 core) + TypeScript (React, Vite, Zustand); SQLite storage; KaTeX and Mermaid for answers
Repo provider (GitHub: gh CLI | GitLab: glab): GitHub (gh CLI), https://github.com/yildizib/my-gpt-desktop (public)
Mobile project (yes/no): no (desktop: macOS, Linux and Windows; mobile is out of scope)
Risk level (low/medium/high): high (handles OAuth tokens, secrets and masked user data)
Maximum epic duration: 2 weeks
Critical core (tested on every change): chat lifecycle pipeline, mask vault and stream unmasker, auth and secret storage, tool approval loop
Setup command (installs dependencies; full QA runs it first, SETUP_CMD): pnpm install --frozen-lockfile
Static check command: see STATIC_CMD in .devflow/qa.conf (Biome lint, tsc, cargo clippy)
Format command: see FORMAT_CMD in .devflow/qa.conf (Biome format, cargo fmt --check)
Method to find affected modules (dependency graph): none (covered by tsc and clippy)
Build command for affected modules: pnpm build && (cd src-tauri && cargo check)
Targeted test command: pnpm test:quick, cargo nextest run (in src-tauri), pnpm test:screen for UI
Quick layer command (.devflow/scripts/quick.sh, reads qa.conf): .devflow/scripts/quick.sh
Contract test command: none yet
Full QA command (.devflow/scripts/full_qa.sh --freeze <epic>): .devflow/scripts/full_qa.sh --freeze <epic>
Secret scan command: gitleaks (see qa.conf)
Dependency scan command: not chosen yet (cargo-audit and pnpm audit are available)
Smoke test scenario: not defined yet
Definition of done for the first release (N scenarios): not defined yet
```

## Decisions so far (from brainstorm, 2026-12-24)

- Shell: Tauri v2. macOS first; Linux and Windows builds added in E11 (2026-12-25).
- Frontend: React + Vite + TypeScript.
- Storage: SQLite, raw data stored locally (optional SQLCipher); tokens in the OS keychain.
- Data model: Project (optional) > Chat > Message; grouping by project, pin and tag.
- Auth: `Provider.auth` is a list of methods (OAuth primary, API key as fallback). OpenAI OAuth first; Claude OAuth is experimental until its terms are verified.
- Chat lifecycle: hook pipeline with a mask vault, buffered stream unmasker, fail-closed critical plugins and an outbound snapshot.
- Plugins: planned first, then dropped (ADR 0006). Masking, SSH and MCP are built into the core.
