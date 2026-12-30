---
id: T02
epic: E21
title: Take the compatible updates of Rust and npm packages
status: done
issue: 140
branch: feature/140/compatible-updates
pr: 18
---
## Goal
Tauri's parts and the other packages are on their latest compatible versions, without a change the user notices.

## Acceptance criteria
- E21-C4: `Cargo.lock` holds at least `tao` 0.38.1, `wry` 0.58.3 and `ureq` 3.6.1, and `package.json` `vite` 8.4.6 and `katex` 0.19.4.
- E21-C5 [manual]: In the installed app, a chat, a formula, an attached file, a web search, an SSH command and an MCP tool work as before.

## Out of scope
- Major versions; the `keyring` upgrade (T03).

## Notes
`cargo update` and `pnpm update` for the named packages, read the change notes of `tao`, `wry` and `ureq`, then quick layer, gate and screen tests. An update that breaks something is left out and named in the pull request.

## Result
`tao` 0.38.0 -> 0.38.1, `wry` 0.58.2 -> 0.58.3, `ureq` 3.6.0 -> 3.6.1 (with `ureq-proto` 0.7.3), `vite` 8.4.5 -> 8.4.6, `katex` 0.19.1 -> 0.19.4. The lock also drops five unused crates (`core-graphics`, `foreign-types` and friends, one `windows-sys`) and adds `objc2-core-video`. Nothing was left out. Type check, quick layer (551), screen tests (165), clippy and Rust tests (218) are green. E21-C5 stays a manual check in the installed app.
