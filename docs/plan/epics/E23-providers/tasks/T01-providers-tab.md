---
id: T01
epic: E23
title: Providers tab
status: in_progress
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
- E23-C5: The Connections and Ollama tabs are gone; the tab order is Providers, Masking, Tools, Tags, Vault, Appearance (SSH and MCP stay as parts of the Tools tab).
- E23-C6: No provider can be hidden any more: the stored `enabledProviders` switch is gone and every kind is in the Add menu.

## Out of scope
- Masking settings (T02), model picker (T03).

## Notes
- The first version of C5 listed SSH and MCP as tabs of their own. They are sub-tabs of Tools since E20 and the epic does not ask to move them, so the criterion now says so. The owner can still ask for the move.
- The Gemini API key is not one of the five kinds. A key saved earlier is still listed (so it can be tested or deleted) but cannot be added again.
- Ollama is a provider only in the Add menu and the list for now. Its masking settings sit at the bottom of the Masking tab until T02 reshapes them.
- The old screen test `providers-off.spec.ts` (E07_C4, hiding Gemini and Claude) was removed because the owner decided that hiding goes away; E23_C6 replaces it.
- Test of an API key provider shows the models the app would offer for it; the core does not call the provider's own model endpoint for keys yet.
