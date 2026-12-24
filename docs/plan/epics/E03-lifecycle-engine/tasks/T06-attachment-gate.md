---
id: T06
epic: E03
title: Attachment gate
status: completed
issue: 40
branch: feature/40/attachment-gate
pr: local (fast-forward into develop)
---
## Goal
Handle images while a masker is active, because image content cannot be masked.

## Acceptance criteria
- E03-C30: With a masker active, attaching an image shows a warning before sending.
- E03-C31: With a masker active and a `block` policy, a message with an image is not sent.
- E03-C32: With masking off, attachments pass without a warning.

## Out of scope
- PDF and file reading (a later plugin that sends extracted text through the normal path).

## Notes
Stage `attachment:transform`.
- E03-C30 is proven at the engine level (the gate returns the warning). The app has no way to attach files yet, so the on-screen warning belongs to the feature that adds attachments; the owner should decide whether to reword C30 or add that task.
