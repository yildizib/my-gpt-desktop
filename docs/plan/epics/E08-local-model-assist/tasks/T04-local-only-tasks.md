---
id: T04
epic: E08
title: Local-only tasks
status: completed        # created | in_progress | blocked | completed
issue: 48
branch: feature/48/local-only-chat
pr: local (fast-forward into develop)
---
## Goal
Let the user run a chat or a single message on the local model, so content that must not reach a cloud AI never leaves the machine.

## Acceptance criteria
- E08-C17: A chat becomes "local only" by choosing an installed Ollama model in the model picker; its messages go to that model and to no cloud provider, and are sent as typed (nothing leaves the computer, so nothing is masked).
- E08-C18: A local-only chat works without any provider sign-in.
- E08-C19: When the local model is unavailable, a local-only chat shows a clear message and sends nothing to the cloud.
- E08-C20 [manual]: A local-only chat is recognisable on screen.

## Out of scope
- Tool calls on the local model.

## Notes
Which things to keep local is the owner's call; confirm the exact scope before starting this task.
- Built on the model id: `ollama:<name>` marks a local chat, so no database change is needed. The Rust core answers such a chat from Ollama (`/api/chat`, streamed) without looking at any account or key. A local chat is never moved to a cloud model, even when Ollama cannot be reached.
- The owner chose whole chats rather than single messages (2026-12-25, by saying to continue with the plan).
