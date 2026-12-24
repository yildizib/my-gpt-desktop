---
id: T04
epic: E03
title: Outbound snapshot and the masking views
status: completed
issue: 38
branch: feature/38/masking-in-the-send-flow
pr: local (fast-forward into develop)
---
## Goal
Save what was sent to the model and show it, with the masked values and the masking switch, as in the agreed prototype.

## Acceptance criteria
- E03-C18: The payload sent to the provider is saved on the message as the outbound snapshot and equals the real request.
- E03-C19: The snapshot contains none of the real values that were masked.
- E03-C20: Masked values are highlighted in a message and the message shows a masked-count badge.
- E03-C21: The "what the model saw" panel shows the screen text, the sent text and the placeholder table.
- E03-C22: "Hide real values" hides the real values in the table.
- E03-C23: Turning the masking switch off sends messages unmasked and shows the warning line under the composer.
- E03-C24 [manual]: The masking views match the prototype.

## Out of scope
- Detection rules (E05 T05).

## Notes
Design: `docs/wireframes/index.html`, screens "masked values" and "what the model saw".
- Design (owner approved "continue the plan" on 2026-12-25): the front end builds the outbound messages (hooks, vault) and hands them to the Rust core, which adds the credential, saves the exact request as the snapshot of the user's message, and sends it. Without outbound messages the core reads the chat as before.
- A minimal built-in masker (emails, IPv4 addresses and the prototype's host pattern) registers on `input:transform` so the views have something real to show. The `pii-masker` plugin (E05 T05) replaces it.
- Known gap against the prototype: masked values are highlighted in the user's text; inside an answer (rendered as Markdown) only the badge shows. E03-C24 is for the owner to judge.
