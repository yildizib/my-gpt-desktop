# 0001: Application stack

- Status: accepted
- Date: 2026-12-24
- Related issue: #

## Context
We are building a lightweight desktop chat client for ChatGPT and Claude, with OAuth sign-in, local chat storage and TypeScript plugins. It must start small and it targets **macOS desktop only**; Windows, Linux and mobile are out of scope. The webview-based shell uses the system WebView (WKWebView on macOS), so framework runtime size is a minor factor; the chat-UI ecosystem and streaming-markdown support matter more.

## Options
1. Tauri v2 + React + Vite + TypeScript: small native binary, Rust core for keychain, SQLite, HTTP streaming and permission checks; the largest chat-UI ecosystem; strong AI-assisted coding quality.
2. Tauri v2 + Svelte 5: less boilerplate and a smaller runtime, but a smaller chat-UI ecosystem and newer syntax.
3. Electron + React: familiar, but a much heavier footprint, against the "lightweight" goal.

## Decision
Tauri v2 with a thin Rust core and a React + Vite + TypeScript frontend. State: Zustand. Styling: Tailwind with shadcn/ui. Markdown: streamdown or react-markdown with shiki. Long lists: virtua. Storage: SQLite. The plugin SDK and the lifecycle engine are plain TypeScript with no framework dependency, so the UI layer can change without touching them.

Package manager: pnpm (amendment, 2026-12-24).

Platform: macOS only (amendment, 2026-12-24). **Changed on 2026-12-25 (E11, owner's decision): macOS, Linux and Windows.** The secret store, the link opener and the ssh helper are chosen per system, and the bundle targets are `all`. The sentence below is the original decision. The bundle targets are `app` and `dmg`; there is no platform abstraction layer, and macOS APIs (Keychain, WKWebView) may be used directly.

Markdown: react-markdown with remark-gfm, long lists with virtua (amendment, 2026-12-25). Unfinished code fences render safely while streaming, which was the deciding requirement. Syntax highlighting with shiki is left for later.

Styling: plain CSS ported from the agreed prototype's design tokens (`src/styles/app.css`) instead of Tailwind with shadcn/ui (amendment, 2026-12-25). The design is frozen and already drawn in CSS, so a second styling layer would only add translation work. This replaces the "Tailwind with shadcn/ui" choice above; revisit it if the number of components grows.

First provider: OpenAI with an API key, through the Chat Completions streaming API (amendment, 2026-12-25). The normalized provider interface (`src-tauri/src/provider`) does not depend on it, so Anthropic follows as a second implementation. The API key lives in the macOS Keychain and streaming runs in the Rust core.

## Consequences
- The Rust core is small: keychain, SQLite access, HTTP and stream proxy, OAuth loopback callback, plugin permission checks.
- Secrets and provider streaming stay in Rust, so API keys never reach the webview unprotected.
- Only one webview engine and one OS to test, so UI differences between platforms are not a concern.
- Revisit this record if another platform is ever wanted: it would need a platform layer for the keychain and the OAuth callback.
