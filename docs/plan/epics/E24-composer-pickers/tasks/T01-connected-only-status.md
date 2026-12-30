---
id: T01
epic: E24
title: Show only connected providers in the sidebar status
status: in_progress
issue: 161
branch: feature/161/connected-only-status
pr:
---
## Goal
The status line at the bottom of the sidebar lists only the providers that are connected, Ollama included when it is added.

## Acceptance criteria
- E24-C1: A provider that is not connected is not shown in the sidebar status; a connected one is shown with a green dot.
- E24-C2: With nothing connected the status area shows nothing (no empty dots, no layout gap).
- E24-C3: Ollama appears in the status when the Ollama provider is added.

## Out of scope
- The Providers tab.
