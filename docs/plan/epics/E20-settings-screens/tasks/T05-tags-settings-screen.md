---
id: T05
epic: E20
title: Build the Tags screen as a list with a separate form
status: completed
issue: 136
branch: feature/136/tags-settings-screen
pr: 10
---
## Goal
Tags are managed the same way as hosts, servers and rules, and none is changed or deleted by accident.

## Acceptance criteria
- E20-C23: The Tags tab shows one line per tag with its coloured label, the number of its chats, "Edit" and "Delete", and "Add tag" is at the head of the list. Without tags it says so.
- E20-C24: A tag is added or changed only by "Save". An empty name, or a name another tag has (ignoring case), cannot be saved and the reason is under the field. If saving fails, the form stays open with the typed values.
- E20-C25: Deleting a tag asks first and says how many chats lose it. "Back" and the unsaved changes question work as in the other forms.

## Out of scope
- Adding tags from the header of a chat, the tag filter and the saved format.

## Notes
Files:
- Create `src/features/settings/TagForm.tsx`; rewrite `TagsTab.tsx`.
- Modify `src/store/app-store.ts`: `createTag` and `updateTag` answer whether the tag was saved.
- Tests: `tests/screen/tags-settings.spec.ts` (new), `tests/quick/tags.test.ts`, `tests/screen/tags.spec.ts` (new steps for E12_C9 and E12_C10; the reason for a taken name is now under the field instead of in the error bar).
