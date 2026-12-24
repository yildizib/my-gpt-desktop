---
id: T04
epic: E03
title: Outbound snapshot and the masking views
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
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
