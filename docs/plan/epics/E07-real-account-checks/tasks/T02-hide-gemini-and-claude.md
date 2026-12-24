---
id: T02
epic: E07
title: Hide Gemini and Claude until they are checked
status: completed        # created | in_progress | blocked | completed
issue: 32
branch: feature/32/hide-gemini-and-claude
pr: local (fast-forward into develop)
---
## Goal
Only OpenAI is offered. Gemini and Claude stay in the code but are hidden and disabled until their real-account checks (T01) pass.

## Acceptance criteria
- E07-C4: By default the Connections tab, the sidebar dots and the model list offer only OpenAI.
- E07-C5: One stored setting (`enabledProviders` = `openai,gemini,claude`) brings Gemini and Claude back without a code change.

## Out of scope
- Removing the Gemini or Claude code.

## Notes
Decided by the owner on 2026-12-25. The E04 screen tests that exercise the Gemini and Claude cards switch them on through the setting.
- #33: the model list failure now names its cause, a failing keychain read no longer falls back to the built-in list, and one provider's failing status read no longer hides the other providers' connection dots.
- #34: the keychain is no longer asked about providers that are switched off (fewer macOS password prompts).
