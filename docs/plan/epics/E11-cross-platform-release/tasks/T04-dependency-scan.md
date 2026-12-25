---
id: T04
epic: E11
title: Dependency scan in the epic gate
status: completed
issue: 73
branch: feature/73/dependency-scan
pr: local (fast-forward into develop)
---
## Goal
The epic gate checks npm and Rust dependencies for known vulnerabilities instead of skipping the step.

## Acceptance criteria
- E11-C13: `DEPS_CMD` runs `pnpm audit` and `cargo audit`, and both report no known vulnerability at the moment (the old `katex` that `remark-math` pulled in is replaced by the one the app uses).

## Out of scope
- Failing the gate on warnings about unmaintained Rust crates that come from the Tauri and keyring stacks.
