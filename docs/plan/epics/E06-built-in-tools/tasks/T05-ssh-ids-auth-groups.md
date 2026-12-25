---
id: T05
epic: E06
title: SSH hosts with ids, key and password logins, and groups
status: created        # created | in_progress | blocked | completed
issue: 66
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Each SSH host has a number the chat can use ("connect to ssh #2"), a login method (the user's SSH setup, a key file or a saved password) and an optional group for sorting. The model never sees or handles a credential: it sends only a host number and a command, and the app itself logs in with the saved secret and relays the command.

## Acceptance criteria
- E06-C32: Each host gets a number (#1, #2, ...) when it is saved. The number never changes and is never given to another host, also after a deletion. The Tools tab shows it.
- E06-C33: The ssh tool takes a host by that number only. A name, an address or a number that is not listed and switched on is refused without any connection. The tool description tells the model which numbers exist, with their names and no addresses.
- E06-C34: The model's call holds only the host number and the command. No user name, address, port, key path or secret is offered to the model or accepted from it.
- E06-C35: A host has a login method: "My SSH setup" (agent and `~/.ssh/config`), "Key file" (a private key file chosen by its path) or "Password".
- E06-C36: A password, or the passphrase of a key file, is kept in the system keychain only. It is never in the hosts file, the chat database, a log, a request to the model or the saved request of a message. After saving, the Tools tab shows only that a secret is saved, and it can be replaced or removed.
- E06-C37: With a saved password or passphrase the app logs in by itself, with no prompt of any kind, and runs the command. A wrong secret is reported as a refused login.
- E06-C38: Deleting a host also deletes its secret from the keychain.
- E06-C39: A host can have a group name. The tab lists hosts under their group headings (hosts without a group under "Ungrouped"), and the group changes nothing else.
- E06-C40: The port field is narrow and starts at 22. Fields are no wider than their content needs.
- E06-C41 [manual]: A real host answers a command with a key file and with a password.

## Out of scope
- A graphical list of the keys in the SSH agent.
- Encrypting the secret with our own key: the system keychain does it.

## Notes
Added on 2026-12-25 at the owner's request while checking E06-C31. The login uses the system `ssh` with `SSH_ASKPASS` set to a helper that prints the secret from the environment of that one process, so no terminal prompt can ever appear. The model addresses hosts by number so that a host name never has to go through the model. E06-C31 is asked again after this task.
