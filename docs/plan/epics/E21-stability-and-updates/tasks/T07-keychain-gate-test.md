---
id: T07
epic: E21
title: Make the keychain gate test run without a person
status: done
issue: 145
branch: feature/145/keychain-gate-test
pr: 21
---
## Goal
The gate test E21-C7 gives the same result when the full QA runs in the background on a frozen copy.

## Acceptance criteria
- E21-C25: The E21-C7 gate test passes with a freshly built test program and no click, in under two minutes.

## Out of scope
- Changing what C7 proves (a secret saved by keyring 3 is read, replaced and removed).

## Notes
Found by the first full QA of E21: the test waited 2690 s, because macOS asks a person to click Allow for a program it has not seen, and the entry was not open to it. The test now builds first and names the built program when it seeds the entry (`security ... -T <program>`), then runs that program itself.

## Result
Red before (full QA run `epic-E21-rc`: read failed after 2690 s), green after with a fresh build directory in 29 s.
