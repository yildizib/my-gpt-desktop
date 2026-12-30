---
id: E21
title: Parallel chats, clearer connection settings, no crash on a damaged PDF, and dependency updates (v0.2.5)
status: in_progress        # created | in_progress | blocked | completed
issue: 138
---
## Goal
Several chats can be answered at the same time, independent of each other. A damaged file ends in a message instead of a closed app, connections and Ollama each get a clear settings tab, and the app is built on current packages, so the three security exceptions of the dependency scan can go. Shipped as v0.2.5.

## Findings (2026-12-30)
- `extract_pdf` in `src-tauri/src/attachments.rs` relies on `catch_unwind`, but the release profile has `panic = "abort"`, where it has no effect. Read from the code, not proven yet. The same kind of crash was seen in v0.2.2 (E19).
- Tauri 2.13.1 is the latest stable version; 3.0 is an alpha. Compatible updates exist for its window parts (`tao` 0.38.1, `wry` 0.58.3), `ureq` 3.6.1, `tokio` 1.55.1 and about 30 others, and for `vite` 8.4.6 and `katex` 0.19.4.
- `keyring` 4.2.0 is stable. A scratch project with it locks `zbus` 5.19.2 and `zvariant` 5.15.2, and `cargo audit` finds no vulnerability there. So RUSTSEC-2026-0724, 0740 and 0741 can leave `audit.toml` with that upgrade.
- One answer at a time is a limit of the front end only (T05, added by the owner on 2026-12-30). The Rust core already runs and stops each answer by its own id.

## Order
T05 parallel chats, T01 PDF crash, T06 connections and Ollama tabs, T02 compatible updates, T03 keyring 4, T04 release. The owner approved the order on 2026-12-30 and added T06 later that day; its place in the order is a proposal.

## Approaches for the crash
1. **`panic = "unwind"` in the release profile (recommended).** `catch_unwind` works again and a panic in one command does not end the app. The program gets somewhat larger; T01 measures it. It does not help against a stack overflow or used-up memory.
2. Read PDFs in a separate process. Also covers overflow, memory and endless reading, but needs a second program or start mode on three systems.
3. Keep `abort` and replace `pdf-extract`. No guarantee that another reader never panics.

If T01 finds a file that ends the app by overflow or memory, approach 2 goes to the owner as a separate proposal.

## Out of scope
- `strip = true` in `Cargo.toml` (its own owner decision).
- Tauri 3 alpha, `keyring` 5 alpha.
- Major updates without a security reason: `jsonwebtoken` 12, `sha2` 0.11, `getrandom` 0.4, `base64` 0.23, TypeScript 7.
- OCR and new file kinds.
