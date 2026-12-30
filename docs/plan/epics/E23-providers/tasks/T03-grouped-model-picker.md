---
id: T03
epic: E23
title: Grouped model picker
status: in_progress
issue: 156
branch: feature/156/grouped-picker
pr:
---
## Goal
The chat model picker shows models grouped by provider, only for added providers.

## Acceptance criteria
- E23-C9: `ModelPicker.tsx` groups models under OpenAI, Gemini, Claude and Ollama.
- E23-C10: A provider that is not added shows no group.
- E23-C11: `src/lib/enabled-providers.ts` and its hiding logic are removed; added records decide what is on.

## Out of scope
- Default model rules.
