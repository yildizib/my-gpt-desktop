---
id: T01
epic: E17
title: The install script
status: completed
issue: 122
branch: feature/122/install-script
pr: local (fast-forward into develop)
---
## Goal
A `install.sh` in the repository root that installs the latest release on macOS and Linux.

## Acceptance criteria
- E17-C1: On macOS (Apple silicon and Intel) and Linux x86_64 the script picks the matching file of the latest release, and a dry run prints its URL without installing.
- E17-C2: On any other system, or when the release has no matching file, the script stops with a clear message and a non-zero exit code.
- E17-C3: The script passes `shellcheck`, and the README shows the install command.

## Out of scope
- The real install (it needs a published release on `main`, see E17-C5).
