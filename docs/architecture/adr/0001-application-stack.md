# 0001: Application stack

- Status: accepted
- Date: 2026-12-24
- Related issue: #

## Context
We are building a lightweight desktop chat client for ChatGPT and Claude, with OAuth sign-in, local chat storage and TypeScript plugins. It must start small, run on macOS first, and keep platform-specific code in one place so Windows and Linux can follow. The webview-based shell uses the system WebView, so framework runtime size is a minor factor; the chat-UI ecosystem and streaming-markdown support matter more.

## Options
1. Tauri v2 + React + Vite + TypeScript: small native binary, Rust core for keychain, SQLite, HTTP streaming and permission checks; the largest chat-UI ecosystem; strong AI-assisted coding quality.
2. Tauri v2 + Svelte 5: less boilerplate and a smaller runtime, but a smaller chat-UI ecosystem and newer syntax.
3. Electron + React: familiar, but a much heavier footprint, against the "lightweight" goal.

## Decision
Tauri v2 with a thin Rust core and a React + Vite + TypeScript frontend. State: Zustand. Styling: Tailwind with shadcn/ui. Markdown: streamdown or react-markdown with shiki. Long lists: virtua. Storage: SQLite. The plugin SDK and the lifecycle engine are plain TypeScript with no framework dependency, so the UI layer can change without touching them.

Still open and settled by amendment to this record before the sub-task that needs it: the package manager (E01 T01), the first provider for the API-key path (E02 T04), and the exact markdown library (E02 T03).

## Consequences
- The Rust core is small: keychain, SQLite access, HTTP and stream proxy, OAuth loopback callback, plugin permission checks.
- Secrets and provider streaming stay in Rust, so API keys never reach the webview unprotected.
- Platform-specific code goes into a single `platform/` module.
- Revisit if the webview differences between macOS, Windows and Linux cause UI bugs we cannot work around.
