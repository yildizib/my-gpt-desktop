---
id: T06
epic: E27
title: Release v0.2.8
status: created
issue: 177
branch: feature/177/release-v028
pr:
---
## Goal
v0.2.8 with E26 and E27 is published, only when the owner says so.

## Acceptance criteria
- E27-C12: The version is 0.2.8 everywhere it is written and `docs/releases/v0.2.8.md` lists the changes.

## Out of scope
- Other work.

## Notes
- Moved from E26 by the owner's decision of 2026-12-31: v0.2.8 ships E26 and E27 together. Its criterion was E26-C15.

## Release plan (prepared 2026-12-31, nothing runs before the owner's word)
It follows the v0.2.7 release (PRs #45, #46, #47).

**Before the release**
1. The owner checks E27-C11 (compact a real chat from "+" and with `/compact`) and E27-C16 (a very long answer with formulas) in a dev build of `develop`.
2. The owner decides T08 (#185, the chat jumping to the top): fix it first (red test, then the fix) if it can be reproduced, or move it to v0.2.9 by decision.

**Version and notes (this branch, into `develop`)**
3. Set 0.2.8 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`.
4. Write `docs/releases/v0.2.8.md` in the v0.2.7 format:
   - What is new: layered compaction (summaries of summaries, only the new part is summarized); `/compact [instructions]`; the "+" menu with Attach files and Compact; the "/" command list; the "Compacting" line with a live percentage and Stop; the summary card; the provider's sent and received tokens in the strip and the ⓘ context panel; Settings › General with auto compaction; a long chat opens with its last 50 messages and loads older ones on scroll.
   - Fixes: preview of a finished block while the answer streams; a very long answer no longer turns the window white.
   - Removed: the token use and "Compact now" in the chat header.
   - What to check on a real machine: E27-C11, E27-C16 (and T08 if it ships).
5. Move `tests/gate/e24-release.test.ts` to `tests/gate/e27-release.test.ts` with the test named `E27_C12` (version 0.2.8 or later in all four files; the notes describe compaction, `/compact`, the token strip and paging).
6. `quick.sh`, commit, PR into `develop`, squash merge.

**Release branch**
7. Create `release/0.2.8` from `develop`. Run `full_qa.sh --freeze E27` on it (tag `epic-E27-rc2`); E27-C12 turns GREEN. Do not go on unless it is GREEN.
8. Record the owner's answers (`verify.py approve E27-C11` and `E27-C16`), then `verify.py close E27`; the closing evidence goes into the E27 closing PR.
9. PR `release/0.2.8` into `main` with a merge commit (`gh pr merge --merge`, never a squash).
10. Tag the merge commit `v0.2.8`, push the tag, and publish the GitHub release `v0.2.8` with `docs/releases/v0.2.8.md` as its notes.
11. Publishing the release starts `.github/workflows/release.yml`, which builds the macOS, Linux and Windows installers and attaches them. Check that both dmg files are on the release; if the macOS runner cancels a build, rerun only the failed jobs.
12. Merge `main` back into `develop` with a PR (merge commit), delete `release/0.2.8`, run `cleanup.sh` (list, OK, `--apply`), remove the `epic-E27-rc*` tags.

**Owner approvals needed:** push, the PRs, the merge into `main`, the tag `v0.2.8` and the GitHub release.
