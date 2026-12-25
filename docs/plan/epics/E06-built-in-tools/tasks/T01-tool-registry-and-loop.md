---
id: T01
epic: E06
title: Tool registry, tool loop and approval dialog
status: created        # created | in_progress | blocked | completed
issue: 56
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
One registry of built-in tools, offered to the model in the request, with the tool loop of E03-T05 connected to the real answer stream.

## Acceptance criteria
- E06-C1: A registered tool's name and parameter schema are included in the OpenAI request.
- E06-C2: Registering a tool name that already exists is rejected.
- E06-C3: A tool call in the answer stream is routed to the tool with that name; an unknown name gets an error result for the model.
- E06-C4: Before a tool runs, an approval dialog shows the tool and its arguments in the masked form the model used and the real form; nothing runs before approval.
- E06-C5: Denying a call tells the model it was denied and the answer goes on.
- E06-C6: The loop stops with a visible error after the maximum number of rounds.
- E06-C7: A tool result that holds sensitive values is masked before the model sees it, and the real values show again in the answer.
- E06-C8: Pressing Stop ends a running tool loop and sends nothing more.

## Out of scope
- The tools themselves (T02, T03) and their settings (T04).

## Notes
Uses the engine of E03-T05 (`runToolLoop`). Only OpenAI requests carry tools for now.
