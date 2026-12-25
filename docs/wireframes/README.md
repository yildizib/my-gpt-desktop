# UI prototype

`index.html` is a clickable prototype (single file, no dependencies, fake data). Open it in a browser. The design is **agreed on 2026-12-24 and frozen**: implementation follows it, and a change to a screen is made here first, then in the plan.

## Screen to plan map

| Screen in the prototype | Where it is planned |
|---|---|
| Sidebar: New chat, search, Projects, Chats, pin, connection dots | E02 T02 |
| Chat header: project selector, model selector, delete | E02 T02, E02 T04 |
| Chat view, streaming, stop, empty state with prompt suggestions | E02 T03 |
| Composer: send, stop, attach | E02 T03 |
| Settings shell (tabs) and Appearance (dark theme) | E02 T05 |
| Project settings (instructions, default model, plugins, chats) | E02 T05 |
| Masked values highlighted in messages and the masking switch with status line | E03 T04 |
| "What the model saw" panel with mapping table and "hide real values" | E03 T04 |
| Settings, Connections (OpenAI and Claude, OAuth and API key) | E04 T06 |
| Settings, Plugins (enable, permissions, critical badge, install from folder) | Dropped (ADR 0006); the built-in Tools tab replaced it, E06 T04 |
| Tool card and approval dialog (placeholder command beside the real one) | E06 T02 |

## Behavior the prototype demonstrates
- Typing an IP, an email or a `*.internal` host in a message masks it; the message shows the real value highlighted, with a masked-count badge.
- "What the model saw" shows the screen text and the sent text side by side, plus the placeholder table.
- Turning masking off shows a warning line under the composer.
- A tool call waits for approval; approving shows the command output.
- Chats move between projects from the header selector without a restart; pinned chats sort first.
- Shortcuts: `⌘K` focus search, `⌘N` new chat, `Enter` send, `Shift+Enter` new line, `Esc` close dialog.
