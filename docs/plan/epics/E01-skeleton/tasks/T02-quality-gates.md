---
id: T02
epic: E01
title: Quality gates and coding standards
status: completed        # created | in_progress | blocked | completed
issue: 3
branch: feature/3/quality-gates
pr: local (fast-forward into develop)
---
## Goal
Fill `.devflow/qa.conf` from the scaffold's real tools, and write `docs/coding-standards.md` from the ADR (draft), so `quick.sh` gives a trustworthy result.

## Acceptance criteria
- E01-C5: `.devflow/scripts/quick.sh` runs the TypeScript lint, format check and unit tests, plus Rust format check and clippy, and exits with code 0 on the scaffold.
- E01-C6: `quick.sh` exits non-zero when a deliberate lint error is introduced (the check is not a no-op).
- E01-C7: Unit tests of the frontend and the Rust core write JUnit XML to the path set in `JUNIT_GLOB`.
- E01-C8: `docs/coding-standards.md` has status `draft from ADR` or `agreed` and names the conventions of Rust and TypeScript.

## Out of scope
- Integration, coverage thresholds and smoke tests (added when there is behavior to test).
- Secret and dependency scanners (decide with the user when installing; propose gitleaks and osv-scanner).

## Notes
- Keep the quick layer to seconds; slow checks go to the epic gate steps.
- Ask the user about missing tools in one round (see `/devflow qa`).
