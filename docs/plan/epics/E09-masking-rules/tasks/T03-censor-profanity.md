---
id: T03
epic: E09
title: Censor swear words with *** and never restore them
status: completed
issue: 68
branch: feature/68/censor-profanity
pr: local (fast-forward into develop)
---
## Goal
Swear words and insults are blanked out before a message leaves the machine. They are replaced by `***` and are not restored in the answer. The default masking skill asks the local model to find them.

## Acceptance criteria
- E09-C20: A value of kind `CENSOR` is sent as `***`, in every message of the history, and the same value is always censored.
- E09-C21: A censored value is never restored: neither the answer nor the vault turns `***` or a `CENSOR` placeholder back into the word.
- E09-C22: A censored word is remembered across a restart, so earlier turns stay censored.
- E09-C23: The outbound view shows `***` for a censored word, and the local model may report the kind `CENSOR`.
- E09-C24: The default masking skill names swear words as a category to find and mark as "censor".

## Out of scope
- A built-in list of swear words; the user can add one as a rule with the kind `CENSOR`.

## Notes
Added on 2026-12-25 at the owner's request.
