---
id: T01
epic: E11
title: Cross-platform core
status: completed
issue: 70
branch: feature/70/cross-platform-core
pr: local (fast-forward into develop)
---
## Goal
The Rust core compiles and works on macOS, Linux and Windows: secrets use each system's own store, links open in the system browser, the ssh password helper works without a Unix shell, and the bundle targets cover all three systems.

## Acceptance criteria
- E11-C1: The keychain uses the system store of each OS (macOS Keychain, Windows Credential Manager, Linux Secret Service); the dependency is chosen per target.
- E11-C2: A web address opens through the system opener of each OS (`open`, `xdg-open`, `rundll32 url.dll,FileProtocolHandler`), and an address with `&` or a space is passed as one argument and never through a shell.
- E11-C3: On Windows the ssh password helper is a `.cmd` file that reads the secret from the environment of the ssh process without it appearing on any command line; on macOS and Linux it stays an executable `.sh`.
- E11-C4: The bundle targets are all three systems' installers and the Windows icon exists.
- E11-C5 [manual]: The app starts and a chat works on Linux and on Windows (owner's check on a real machine).

## Out of scope
- Signing; running stdio MCP servers through `npx.cmd` on Windows (the server command is entered by the user).
