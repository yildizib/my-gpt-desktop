---
id: T01
epic: E20
title: Build the sub-tabs, the shared form parts and the SSH screen
status: completed
issue: 132
branch: feature/132/ssh-settings-screen
pr: 7
---
## Goal
The Tools tab is split into sub-tabs, and SSH hosts are a short list with a separate form.

## Acceptance criteria
- E20-C1: The Tools tab has the sub-tabs "SSH hosts", "MCP servers" and "Web access"; only the chosen one is shown, and it is still chosen after visiting another settings tab.
- E20-C2: Each saved host is one line with its number, name, `user@host:port` and switch, under its group heading, and no input field; the switch works in the list.
- E20-C3: "Add host" is above the list. It and a click on a host replace the list with the form; "Save" and "Cancel" return to the list, and "Cancel" changes nothing.
- E20-C4: The form has the parts "Connection" and "Login" and shows only the fields of the chosen login method. A new form shows no problem text until a field was left or changed.
- E20-C5: "Save and test" saves a new or changed host, stays in the form and shows the result there. Pressing it again does not add a second host.
- E20-C6: When the host is saved but its password is not, the reason is shown, the form keeps what was typed, and saving again completes the same host without a duplicate.
- E20-C7: With unsaved changes, "Back", a sub-tab, a settings tab, a chat, a project, "New chat" and Cmd+N ask first. "Keep editing" keeps everything typed; "Discard changes" continues to the chosen place. Without changes nothing is asked.
- E20-C8: Deleting a host asks first and names the host; "Cancel" keeps the host and its secret.
- E20-C9: Groups are managed behind "Manage groups", not above the hosts, and work as before.
- E20-C10: In a window 900 pixels wide, a long name or address is shortened in the list and the switch stays visible.

## Out of scope
- The MCP and masking screens: they only move into their sub-tab here.

## Notes
Files:
- Create `src/features/settings/SubTabs.tsx`: `SubTabs<T extends string>({ label, tabs, active, onSelect })`, a second `role="tablist"` with `tabs: ReadonlyArray<{ id: T; label: string }>`.
- Create `src/features/settings/ConfirmDialog.tsx`: `ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onCancel })`, same overlay as `ToolApprovalDialog`; focus starts on the cancel button and Escape cancels.
- Create `src/features/settings/FormShell.tsx`: `FormShell({ title, dirty, onBack, children })`, with "‹ Back"; it reports `dirty` to the store and clears it when it closes.
- Create `src/features/settings/FormField.tsx`: `FormField({ label, hint?, problem?, children })`; shows the problem after the field was left or changed.
- Create `src/features/settings/SshHostList.tsx`, `SshHostForm.tsx`, `SshGroups.tsx`; `SshHostsSection.tsx` keeps only loading, saving and which of them is shown.
- Modify `src/store/app-store.ts`: `ToolsTab = "ssh" | "mcp" | "web"`, `toolsTab`, `setToolsTab(tab)`, `unsavedForm: boolean`, `setUnsavedForm(value)`, `pendingLeave: (() => void) | null`, `answerLeave(discard: boolean)`. `openChat`, `openProject`, `newChat`, `createProject`, `setSettingsTab` and `setToolsTab` pass through one helper `leaveForm(action)`: it runs the action, or keeps it in `pendingLeave` while `unsavedForm` is true. "Back" uses the same helper.
- Modify `ToolsTab.tsx`, `SettingsPage.tsx` (shows the leave dialog), `src/styles/app.css`.
- Tests: `tests/quick/unsaved-form.test.ts` (new, the store part of C7), `tests/screen/ssh-settings.spec.ts` (new, C1 to C10), `tests/screen/tools-settings.spec.ts` (new steps). `tests/screen/tauri-mock.ts` gets an option that makes `set_ssh_secret` fail once.

Steps:
1. Store test for `leaveForm` red, then the store change, then green.
2. Screen tests C1 to C10 red with `pnpm test:screen ssh-settings`, then the shared parts and the SSH screen, then green.
3. Adapt the steps of the old SSH and web access tests; run `tools-settings`, `web-tools` and `tools`.
4. Look at the screen in light and dark, then `.devflow/scripts/quick.sh` and commit.
