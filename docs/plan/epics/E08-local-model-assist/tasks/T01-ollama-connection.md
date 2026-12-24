---
id: T01
epic: E08
title: Ollama connection with a safe fallback
status: created        # created | in_progress | blocked | completed
issue: 41
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Talk to a local Ollama server (default `http://127.0.0.1:11434`): check that it runs, list its models and ask one. A missing server is a normal state, not a failure.

## Acceptance criteria
- E08-C1: With Ollama running, the status check reports it as available and lists the installed models.
- E08-C2: With Ollama not running, the status check reports "not available" without throwing and without a visible error.
- E08-C3: A request to a server that is slow or broken ends after a time limit and reports a failure value, not an exception.
- E08-C4: Requests go to a loopback address only; any other address is refused unless the user confirmed it in Settings.
- E08-C5: The requests are made by the Rust core, so the web view needs no network permission for it.

## Out of scope
- The Settings screen (T02) and the masking use (T03).

## Notes
Prompts and answers are never written to logs.
