---
id: T01
epic: E01
title: Stack decision record and scaffold
status: completed        # created | in_progress | blocked | completed
issue: 2
branch: feature/2/stack-and-scaffold
pr: local (fast-forward into develop)
---
## Goal
Record the stack in an ADR and create a Tauri v2 + React + Vite + TypeScript project that starts on macOS.

## Acceptance criteria
- E01-C1: An accepted decision record in `docs/architecture/adr/` names Tauri v2, React, Vite, TypeScript, Zustand, Tailwind with shadcn/ui, and SQLite.
- E01-C2: The frontend builds with a single command and the build exits with code 0.
- E01-C3: The Rust core compiles with `cargo check` and exits with code 0.
- E01-C4 [manual]: `tauri dev` opens a window that shows the empty app shell on macOS.
- E01-C9: The Tauri bundle configuration builds desktop installers only (`all`) and generates no mobile target. (Changed in E11 on 2026-12-25: it was macOS only before the owner asked for Linux and Windows builds.)

## Out of scope
- Sidebar, chat view, database or any provider code.

## Notes
- The app is macOS only; no platform abstraction layer. Package manager is pnpm (ADR 0001).
- The generated demo code (greet command, opener plugin, sample assets) is removed so the shell is empty.
