---
id: T03
epic: E20
title: Build the masking screen: pattern test, rule list and a form with a live preview
status: in_progress
issue: 134
branch: feature/134/masking-settings-screen
pr:
---
## Goal
A masking rule is written and tried in one place, and changes only when it is saved.

## Acceptance criteria
- E20-C15: The Masking tab shows the pattern test on top and the rule list under it, with "Add rule" at the head of the list. Each rule is one line with its name as the description, its placeholder such as `<EMAIL_1>`, its pattern shortened with "…" when it does not fit, its switch, "Edit" and "Delete".
- E20-C16: In the rule form a sample text is right under the pattern, and the result with only this rule changes while typing; it says so when nothing in the sample matches, or when the pattern is not valid.
- E20-C17: A rule being typed is not saved and masks nothing until "Save"; "Cancel" keeps the old rule. A rule that is not valid cannot be saved, and the reason is under the field it belongs to.
- E20-C18: A saved rule that cannot be used is marked "Not used" in the list, and "Edit" shows the reason.
- E20-C19: Deleting a rule and "Restore defaults" ask first. "Back" and the unsaved changes question work as in the SSH form.
- E20-C20: The test above the list shows what a sample becomes with all saved rules that are switched on.

## Out of scope
- The default rules, the matching itself and the local model's masking skill.

## Notes
The owner replaced the "Rules" and "Try it" sub-tabs with this layout on 2026-12-30.

Files:
- Create `src/features/settings/RuleList.tsx`, `RuleForm.tsx`, `RuleTester.tsx`; `MaskingTab.tsx` keeps the saved rules and which of them is shown. `rulesToSave` is no longer needed.
- Modify `src/lifecycle/masking-rules.ts`: add `ruleProblems(rule): Partial<Record<"name" | "kind" | "pattern", string>>`; `validateRule` returns the first of them, with the same texts as today.
- Tests: `tests/quick/masking-rules.test.ts` (`ruleProblems`), `tests/screen/masking-settings.spec.ts` (new, C15 to C20), `tests/screen/masking-rules.spec.ts` (new steps for E09_C8 to C13).

Steps: `ruleProblems` test red and green, screen tests red, screen, tests green, old tests adapted, `quick.sh`, commit.
