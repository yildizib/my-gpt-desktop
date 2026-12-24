---
id: T01
epic: E09
title: Rule engine
status: completed
issue: 52
branch: feature/52/masking-rule-engine
pr: local (fast-forward into develop)
---
## Goal
A list of masking rules replaces the three fixed patterns of the built-in masker, with the same result by default.

## Acceptance criteria
- E09-C1: With the default rules, emails, IPv4 addresses and internal-looking host names are masked exactly as before (same placeholders, same values).
- E09-C2: A rule has a name, a placeholder kind, a pattern and an on/off state; the list is saved and restored, and a damaged or missing saved list falls back to the defaults.
- E09-C3: A switched-off rule is not applied; a custom rule masks its matches with its own kind (for example `<PROJECT_1>`).
- E09-C4: A pattern that is not a valid expression, that matches empty text, or that is longer than 500 characters is refused with a reason; a stored rule that cannot be used is skipped and never stops a message from being sent.
- E09-C5: A placeholder kind must be capital letters and digits starting with a letter.
- E09-C6: A rule never changes a placeholder that is already in the text, and the same value always gets the same placeholder across rules.
- E09-C7: The rules are used for the outbound messages and for tool results (the same masker).

## Out of scope
- The Settings screen (T02).
- Rules run one after the other, in list order, over the text between placeholders. Each rule compiles with the case-insensitive and global flags.
- A pattern that takes very long to match (for example nested repeats) is not detected; see the epic's out of scope.
