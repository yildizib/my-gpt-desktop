---
id: T02
epic: E06
title: Built-in ssh tool
status: completed
issue: 57
branch: feature/57/ssh-tool
pr: local (fast-forward into develop)
---
## Goal
Let the model run a command on a host over SSH, only for hosts the user listed and only after approval.

## Acceptance criteria
- E06-C9: A command on a host that is not in the user's allowed list is refused without any connection.
- E06-C10: A command runs only after the user approved that exact command and host.
- E06-C11: Host keys are checked against the user's known hosts; an unknown host or a changed key stops the command with the reason, and an unknown host can be accepted only by an explicit confirmation.
- E06-C12: A command ends after a time limit and its output is cut at a size limit, with a note that it was cut.
- E06-C13: The app keeps no SSH credential in its own files or database (a saved password or key passphrase lives only in the system keychain, see E06-C36), and a password prompt is never opened.
- E06-C14: The output returns to the model masked, with host names and addresses as placeholders.
Moved by the owner's decision (not tried yet): the real test host check is now E07-C6 in E07-T03.

## Out of scope
- File transfer, interactive shells and port forwarding.

## Notes
Runs through the system `ssh` program started by the Rust core, with batch mode, strict host key checking and a connect timeout. The real test host check is E07-C6.
The host list is kept in `ssh-hosts.json` in the app data folder. The core has the command `accept_ssh_host_key`, which trusts a listed host's key only when the app calls it; the confirmation dialog for it is part of T04. The real test host check moved to E07-C6.
