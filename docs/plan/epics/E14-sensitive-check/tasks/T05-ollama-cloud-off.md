---
id: T05
epic: E14
title: Ollama cloud models are off by default
status: completed
issue: 99
branch: feature/99/ollama-cloud-off
pr: local (fast-forward into develop)
---
## Goal
A model that Ollama runs on its servers (a name such as `gemma4:31b-cloud` or `kimi-k3:cloud`) is not on this computer, so private text sent to it would leave the machine. These models are marked, off by default, and only usable after the user turns them on.

## Acceptance criteria
- E14-C16: A model is recognised as a cloud model when its name ends in `:cloud` or `-cloud`, or when Ollama reports a remote host for it.
- E14-C17: Cloud models are off by default: they are not offered as the masking helper, for local-only tasks or in local chats, and a saved choice of one is ignored with a note.
- E14-C18: In the model list a cloud model is marked "cloud, not local", with a note that its text leaves this computer; local models are not marked.
- E14-C19: The local model card has a switch "Allow Ollama cloud models", off by default and with a warning; when it is switched on the cloud models can be chosen, and they keep the mark.
- E14-C20: Turning the switch off again removes a cloud model from every place it was chosen, and the masking helper then falls back to the code filter alone instead of using it.
- E14-C21: A message is never sent to a cloud model by the private-data scan or by the masking helper unless the switch is on (a test with a fake Ollama that lists one local and one cloud model).

## Out of scope
- Using Ollama cloud models for answers in a normal chat (they are a cloud provider, not a local one).
