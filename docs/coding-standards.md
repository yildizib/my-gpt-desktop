# Coding standards

How code is written in this project. It belongs to the project: `/devflow update` never overwrites it. The assistant fills it from the existing code (`/devflow init`) and asks the user only where the code does not give an answer. Without code yet, it prepares a draft from the language and technology named in the decision records (`docs/architecture/adr/`) or the project profile, and checks it against the code later. Every rule names its source: a file that shows it, a tool configuration, a decision record with the convention it implies, or the user's decision with its date.

Status: draft from ADR 0001 (2026-12-24)
<!-- not filled in yet | draft from ADR NNNN (YYYY-MM-DD) | agreed (YYYY-MM-DD) -->

What a formatter or linter already enforces is not repeated here; name the tool and its configuration file instead.

| Topic | Rule | Source |
|---|---|---|
| Formatter and linter (TypeScript) | Biome formats and lints; unused imports and variables are errors. Do not argue with the formatter. | `biome.json` |
| Formatter and linter (Rust) | `cargo fmt` formats; `cargo clippy -D warnings` must be clean. | ADR 0001, Rust defaults |
| File and folder names (TypeScript) | Components in `PascalCase.tsx`; everything else `kebab-case.ts`. Folders are `kebab-case`. | ADR 0001, common React and TypeScript convention; to confirm with the first components |
| File and folder names (Rust) | `snake_case.rs` modules, one module per concern. | Rust API guidelines (RFC 430) |
| Types, classes, components | `PascalCase` for types, interfaces and components. No `I` prefix on interfaces. | TypeScript convention |
| Functions, methods, variables | TypeScript `camelCase`; Rust `snake_case`. Names state intent and unit (`timeoutMs`), not type (`handleData`). | TypeScript and Rust conventions |
| Constants, enums | TypeScript `UPPER_SNAKE_CASE` for true constants; string-literal unions instead of `enum`. Rust `UPPER_SNAKE_CASE` for consts, `PascalCase` for enum variants. | TypeScript and Rust conventions |
| Database tables, columns, migrations | `snake_case`, plural table names (`chats`, `messages`); a numbered, forward-only migration per change. | ADR 0001, ADR 0002 |
| API paths and fields | Not applicable: no HTTP API of our own. Tauri command names are `snake_case` in Rust and called with the same name from TypeScript. | ADR 0001 |
| Test files and test names | Vitest files `*.test.ts` under `tests/`; Rust tests in the module they test. A test that proves an acceptance criterion carries its ID in the name (`E02_C7_...`). Names say what the user or caller sees. | `.devflow/qa/test-structure.md` |
| Folder structure and layers | Rust core: keychain, SQLite, provider streaming, permission checks. TypeScript: lifecycle engine and plugin SDK have no UI or framework dependency; UI code may call them, never the reverse. | ADR 0001, ADR 0003 |
| Imports | Absolute imports from `src/`; Biome sorts them. No deep imports into another module's internals. | `biome.json` |
| Error handling | Handle expected failures explicitly. Rust returns `Result` with context; no `unwrap` outside tests. TypeScript: no empty `catch`. Errors shown to the user say what to do next. | Engineering defaults in the user's AGENTS.md |
| Logging | Never log tokens, API keys or message text. Log events and ids only. | `docs/architecture/adr/0002-raw-storage-masking-at-boundary.md`, `.devflow/security/security.md` |
| Comments and documentation | Comments explain why, not what. Everything written in the repository is in English. | AGENTS.md rule 8 |

## Open points to confirm with the user

- File naming for components (`PascalCase.tsx`) and the absolute-import alias, once the first components exist (E02).
- Whether plural table names and `snake_case` columns are wanted (E02 T01).

## Known exceptions

None yet.
