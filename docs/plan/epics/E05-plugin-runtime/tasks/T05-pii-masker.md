---
id: T05
epic: E05
title: Reference plugin: pii-masker
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
The first real plugin; it proves the whole lifecycle.

## Acceptance criteria
- E05-C18: Emails, IP addresses and hostnames matching the configured rules are masked before sending.
- E05-C19: A round trip shows real values on screen while the provider received only placeholders.
- E05-C20: A placeholder split across streamed chunks is restored (integration with E03 T03).
- E05-C21: The rules can be edited in the plugin's settings.
- E05-C22 [manual]: Masking and the "what the model saw" view behave like the prototype.

## Out of scope
- Machine-learning based detection.

## Notes
Marked `critical` with the highest priority.
