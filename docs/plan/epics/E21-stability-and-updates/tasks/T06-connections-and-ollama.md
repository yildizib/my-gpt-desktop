---
id: T06
epic: E21
title: Connections as a list, Ollama in its own tab
status: created
issue: 144
branch: feature/144/connections-and-ollama
pr:
---
## Goal
The user sees at a glance which accounts and keys are connected, adds, updates and deletes them like SSH hosts, MCP servers, masking rules and tags, and finds everything about Ollama in one ordered tab.

## Screens
Settings tabs: Connections, Ollama, Masking, Tools, Tags, Appearance.

```
Connections                              Ollama
[+ Add connection]                       Use a local model            [switch]  Running
ChatGPT account   name@…   Connected     -- Server ----------------------------------
                  [Update] [Delete]      Address [ http://127.0.0.1:11434 ]   [Test]
OpenAI API key    saved    Connected     -- Model -----------------------------------
                  [Update] [Delete]      [ Choose a model v ]
                                         -- Permissions -----------------------------
                                         [ ] Allow Ollama cloud models
                                             Your text leaves this computer.
                                         [ ] Allow a server on another computer
                                             It will see your real text.
                                         -- Masking rule text -----------------------
                                         [ text area                    ]
                                         [Reset to default]
```

## Acceptance criteria
- E21-C19: The Connections tab lists only what is connected, one row each with its kind, its account when known and its status, with "Update" and "Delete"; "Add connection" is above the list, and an empty list says what to do.
- E21-C20: "Add connection" and "Update" open a separate form in place of the list. Adding offers only the kinds that are switched on and not connected yet. A saved key is never shown again; "Update" replaces it, and Cancel or a failed save keeps the old one.
- E21-C21: "Update" of the ChatGPT account signs in again. "Delete" asks first, then signs out or removes the key; the list, the model picker and the sidebar dots follow.
- E21-C22: Ollama has its own tab with the groups Server, Model, Permissions and Masking rule text, each with a visible heading and border. The check boxes stand together in Permissions, each with its warning below it, and the rule text is the last group. No Ollama setting is left in Connections.
- E21-C23: Every Ollama setting saved before the update is kept and works as before, including the test, the hint for hidden cloud models and "Reset to default".
- E21-C24 [manual]: The owner finds both tabs clear in the installed app, in the light and the dark theme.

## Out of scope
- Several accounts or several keys of one provider: the core keeps one of each.
- Switching on Gemini and Claude (E07).
- New Ollama features.

## Notes
Reuse the list and form parts of E20 (`FormShell`, `FormField`, `ConfirmDialog`) and its warning for unsaved changes. The settings of Ollama stay under the same storage key. The existing screen tests of E04, E07 and E08 keep what they prove; only the way to the control changes (tab, form).
