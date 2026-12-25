---
id: T07
epic: E12
title: No built-in models while nothing is connected
status: completed
issue: 104
branch: feature/104/no-models-until-connected
pr: local (fast-forward into develop)
---
## Goal
The app offers only models the user can really use. With no account, no API key and the local model off, no model is shown and the app says how to get one, instead of showing a built-in list such as GPT-5.

## Notes
- Today the core returns a built-in OpenAI list when there is no sign-in, and every new chat starts on the fixed model `gpt-5`.
- A saved OpenAI API key still gets the built-in list (the key is a connection). A signed-in account gets its own catalog (unchanged). Gemini, Claude and the local models keep their current rules.
- A chat that already holds a model that is not offered keeps its name and is shown as not available (unchanged).

## Acceptance criteria
- E12-C24: The core offers no OpenAI model when there is no signed-in account and no saved API key; with a saved key it offers the built-in list; with an account it offers the account's catalog.
- E12-C25: A new chat starts on the first available model, or with no model when none is available; the fixed `gpt-5` default is gone (also for a new project).
- E12-C26: With no model available, the model picker and the composer say so and point to Settings (Connections or the local model), and sending is off; nothing is sent.
- E12-C27: When a model becomes available (sign-in, saved key, local model switched on), a chat without a model gets the first available one and sending works again, without a restart.
- E12-C28 [manual]: On a fresh start with nothing connected the app shows no GPT models, the message is clear, and connecting an account or the local model fixes it.

## Out of scope
- Fetching the model list with an API key (the built-in list stays for keys).
- Changes to how Gemini or Claude list their models.
