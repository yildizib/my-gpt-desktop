---
id: T06
epic: E12
title: Automatic chat title that the user can take over
status: completed
issue: 102
branch: feature/102/automatic-chat-title
pr: local (fast-forward into develop)
---
## Goal
A new chat gets a short, meaningful title from the AI after the first answer. Once the user renames the chat, the title belongs to the user for good.

## Notes
- Each chat keeps where its title came from: `default` (still "New chat"), `auto` (made by the AI) or `user` (typed by the user). Existing chats whose title is not "New chat" count as `user`, the others as `default`.
- The title is made once, after the first complete answer, while the source is `default`. If it fails (offline, no model, refusal), the chat keeps "New chat" and tries again after the next answer. It never shows an error for this.
- Privacy: the title request is built like any message. With masking on, only masked text goes out, and the title that comes back is restored locally. A chat that uses a local model makes its title with that local model, so nothing leaves the computer.
- A rename by the user, in the header or anywhere else, sets the source to `user`. An `auto` title may be renamed by the user too; it then becomes `user`.

## Acceptance criteria
- E12-C19: Each chat stores the source of its title (`default`, `auto` or `user`); a database from the previous version opens with the right source for every chat.
- E12-C20: After the first complete answer in a chat whose title is still the default, the chat is renamed to a title of at most 60 characters made by the AI, and the sidebar and header show it.
- E12-C21: A title typed by the user is never changed by the AI afterwards, not even when the chat is still named "New chat"; after the AI title was made, no second AI title is made.
- E12-C22: The title request goes through the masking path (masked out, restored in); a local chat uses the local model, and a failed request leaves the title and shows no error.
- E12-C23 [manual]: The automatic titles read well on real chats, and renaming one by hand sticks.

## Out of scope
- Choosing the model that makes titles.
- Re-titling a chat as the topic changes.
