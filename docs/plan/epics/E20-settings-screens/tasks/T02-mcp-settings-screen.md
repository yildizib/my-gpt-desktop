---
id: T02
epic: E20
title: Build the MCP screen as a list with a separate form
status: completed
issue: 133
branch: feature/133/mcp-settings-screen
pr: 8
---
## Goal
MCP servers use the same list and form as SSH hosts.

## Acceptance criteria
- E20-C11: Each saved server is one line with its name, its kind, its command or address, and its switch; a failed last connection is visible in the line.
- E20-C12: The form asks for the kind first ("Program on this computer" or "Web address"), then shows only the fields of that kind, each with an example.
- E20-C13: "Test" works before saving, shows the tool names or the reason it failed, and saves nothing.
- E20-C14: "Save", "Cancel", "Back", the unsaved changes question and the delete question work as in the SSH form.

## Out of scope
- Environment variables, and arguments that contain a space; the hint under the field says that arguments are separated by spaces.

## Notes
Files:
- Create `src/features/settings/McpServerList.tsx` and `McpServerForm.tsx`; `McpServersSection.tsx` keeps loading, saving and which of them is shown.
- Uses `FormShell`, `FormField`, `ConfirmDialog` and `leaveForm` from T01, and `validateServer`. Found while building: a name with spaces around it passed the check for a name that is already used, for servers and for hosts; both checks now ignore those spaces.
- Tests: `tests/screen/mcp-settings.spec.ts` (new, C11 to C14), `tests/screen/tools-settings.spec.ts` (new steps for E06_C27 to C30).

Steps: tests red, list and form, tests green, old tests adapted, `quick.sh`, commit.
