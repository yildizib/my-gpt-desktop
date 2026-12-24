---
id: T06
epic: E03
title: Attachment gate
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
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
