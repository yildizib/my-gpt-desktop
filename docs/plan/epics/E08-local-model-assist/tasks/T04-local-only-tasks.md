---
id: T04
epic: E08
title: Local-only tasks
status: created        # created | in_progress | blocked | completed
issue: 41
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Let the user run a chat or a single message on the local model, so content that must not reach a cloud AI never leaves the machine.

## Acceptance criteria
- E08-C17: A chat can be set to "local only"; its messages go to the Ollama model and to no cloud provider.
- E08-C18: A local-only chat works without any provider sign-in.
- E08-C19: When the local model is unavailable, a local-only chat shows a clear message and sends nothing to the cloud.
- E08-C20 [manual]: A local-only chat is recognisable on screen.

## Out of scope
- Tool calls on the local model.

## Notes
Which things to keep local is the owner's call; confirm the exact scope before starting this task.
