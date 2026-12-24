---
id: T02
epic: E09
title: Masking tab in Settings
status: completed
issue: 53
branch: feature/53/masking-tab
pr: local (fast-forward into develop)
---
## Goal
Show the rules the masker uses and let the user change them, with a safe way back to the defaults.

## Acceptance criteria
- E09-C8: Settings has a "Masking" tab that lists every rule with its name, kind, pattern and an on/off switch.
- E09-C9: A rule can be added, edited and deleted, including the default ones.
- E09-C10: A rule with an invalid pattern or kind shows the reason next to the field and is not saved.
- E09-C11: "Restore defaults" brings back the three default rules and removes the changes.
- E09-C12: A "Try it" box shows what a sample text becomes with the current rules, before any message is sent.
- E09-C13: The rules are restored after a restart, and a rule added in Settings masks the next message that is sent.
- E09-C14 [manual]: The tab is understandable and looks like the other Settings tabs.

## Out of scope
- Importing and exporting rules.
- An edit that makes a rule invalid shows the reason and is not saved: after a restart the last valid version is back. A new rule is saved once it is valid.
