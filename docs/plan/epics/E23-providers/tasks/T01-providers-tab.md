---
id: T01
epic: E23
title: Providers tab
status: created
issue: 154
branch: feature/154/providers-tab
pr:
---
## Goal
A single tab to add, test, edit and delete provider connections.

## Acceptance criteria
- E23-C1: The Add menu lists the five kinds; a kind that is already added is disabled.
- E23-C2: Each kind can be added with its own form (API key, OAuth sign-in, or Ollama address), listed, edited and deleted.
- E23-C3: Deleting a provider asks for confirmation and removes its secret from the vault; for OAuth it also signs out.
- E23-C4: Test fetches the model list and shows `✓ N models` or a readable error.
- E23-C5: The Connections and Ollama tabs are gone; tab order is Providers, SSH, MCP, Masking, Tools, Tags, Vault, Appearance.

## Out of scope
- Masking settings (T02), model picker (T03).
