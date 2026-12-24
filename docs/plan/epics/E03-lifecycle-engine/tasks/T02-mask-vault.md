---
id: T02
epic: E03
title: Mask vault
status: created        # created | in_progress | blocked | completed
issue:
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A per-chat vault that maps real values to deterministic placeholders and back.

## Acceptance criteria
- E03-C7: The same value in the same chat always maps to the same placeholder.
- E03-C8: The same value in two different chats is kept in separate vaults.
- E03-C9: `unmask` restores the original text from a masked text.
- E03-C10: `unmaskDeep` restores values inside nested objects and arrays (tool arguments).
- E03-C11: An unknown placeholder in a text is left unchanged by `unmask`.
- E03-C12: Deleting a chat deletes its vault.

## Out of scope
- Which values to detect (that is the masker plugin, E05 T05).

## Notes
Placeholders look like `<EMAIL_1>`, `<IP_2>`, `<HOST_1>`. See ADR 0002.
