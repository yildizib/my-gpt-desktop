---
id: T01
epic: E04
title: OAuth terms and feasibility research
status: completed        # created | in_progress | blocked | completed
issue: 10
branch: feature/10/oauth-research
pr: local (fast-forward into develop)
---
## Goal
Establish, with sources, whether OpenAI and Claude OAuth sign-in may be used by a third-party desktop app, and how.

## Acceptance criteria
- E04-C1: A decision record states the findings on OpenAI sign-in, with links to the sources and the date checked.
- E04-C2: A decision record states the findings on Claude sign-in, with links to the sources and the date checked.
- E04-C3: The record ends with a go or no-go for T03 and T05 and the consequences for the plan.

## Out of scope
- Implementing any sign-in.

## Notes
Anthropic may restrict subscription sign-in outside its own tools. The result decides T05.

## Result
See docs/architecture/adr/0004-oauth-feasibility.md. OpenAI: go. Claude: no-go.
