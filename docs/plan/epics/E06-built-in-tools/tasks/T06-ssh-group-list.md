---
id: T06
epic: E06
title: SSH groups as a managed list
status: completed
issue: 67
branch: feature/67/ssh-groups-list
pr: local (fast-forward into develop)
---
## Goal
Groups are a list the user manages. A host picks its group from a combo box when it is added or edited, and a group that still has hosts cannot be deleted.

## Acceptance criteria
- E06-C42: The SSH section has a "Groups" list where a group can be added and deleted.
- E06-C43: The host form has a "Group" combo box with "Ungrouped" and the existing groups; a group cannot be typed into it freely.
- E06-C44: A group that has hosts cannot be deleted: the button is off and says why, and the core also refuses.
- E06-C45: A group name that is empty or already exists is refused with the reason.
- E06-C46: The groups are restored after a restart, and a group that was only used by saved hosts before this task is listed too.

## Out of scope
- Renaming a group; nested groups.

## Notes
Added on 2026-12-25 at the owner's request. Replaces the free-text group field of T05 (E06-C39 still holds: hosts are listed under their group).
