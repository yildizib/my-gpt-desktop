---
id: T01
epic: E01
title: Stack decision record and scaffold
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Record the stack in an ADR and create a Tauri v2 + React + Vite + TypeScript project that starts on macOS.

## Acceptance criteria
- E01-C1: An accepted decision record in `docs/architecture/adr/` names Tauri v2, React, Vite, TypeScript, Zustand, Tailwind with shadcn/ui, and SQLite.
- E01-C2: The frontend builds with a single command and the build exits with code 0.
- E01-C3: The Rust core compiles with `cargo check` and exits with code 0.
- E01-C4 [manual]: `tauri dev` opens a window that shows the empty app shell on macOS.

## Out of scope
- Sidebar, chat view, database or any provider code.

## Notes
- Platform-specific Rust code goes into one `platform/` module from the start.
- Choice of package manager (npm, pnpm) is made in the ADR.
