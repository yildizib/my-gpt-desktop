---
id: T03
epic: E20
title: Build the masking screen as a list, a form with a live preview and a Try it sub-tab
status: created
issue: 134
branch: feature/134/masking-settings-screen
pr:
---
## Goal
A masking rule is written and tried in one place, and changes only when it is saved.

## Acceptance criteria
- E20-C15: The Masking tab has the sub-tabs "Rules" and "Try it". Each rule is one line with its name, its placeholder such as `<EMAIL_1>`, its pattern and its switch.
- E20-C16: In the rule form a sample text is right under the pattern, and the result with only this rule changes while typing; it says so when nothing in the sample matches, or when the pattern is not valid.
- E20-C17: A rule being typed is not saved and masks nothing until "Save"; "Cancel" keeps the old rule. A rule that is not valid cannot be saved, and the reason is under the field it belongs to.
- E20-C18: A saved rule that cannot be used is marked "Not used" in the list, and opening it shows the reason.
- E20-C19: Deleting a rule and "Restore defaults" ask first. "Back" and the unsaved changes question work as in the SSH form.
- E20-C20: "Try it" shows what a sample becomes with all saved rules that are switched on.

## Out of scope
- The default rules, the matching itself and the local model's masking skill.

## Notes
Files:
- Create `src/features/settings/RuleList.tsx`, `RuleForm.tsx`, `RuleTryIt.tsx`; `MaskingTab.tsx` keeps the saved rules and which of them is shown. `rulesToSave` is no longer needed.
- Modify `src/lifecycle/masking-rules.ts`: add `ruleProblem(rule): { field: "name" | "kind" | "pattern"; message: string } | null`; `validateRule` returns its message, with the same texts as today.
- Modify `src/store/app-store.ts`: `MaskingTab = "rules" | "try"`, `maskingTab`, `setMaskingTab(tab)` through `leaveForm`.
- Tests: `tests/quick/masking-rules.test.ts` (`ruleProblem`), `tests/screen/masking-settings.spec.ts` (new, C15 to C20), `tests/screen/masking-rules.spec.ts` (new steps for E09_C8 to C13).

Steps: `ruleProblem` test red and green, screen tests red, screen, tests green, old tests adapted, `quick.sh`, commit.
