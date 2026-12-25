---
id: T03
epic: E18
title: Release v0.2.2
status: completed
issue: 127
branch: hotfix/125/delete-project-and-chat
pr: local (hotfix branch, merged into main and develop)
---
## Goal
Publish the delete fix and web access as hotfix v0.2.2.

## Acceptance criteria
- E18-C9: The version is 0.2.2 in package.json, tauri.conf.json and Cargo.toml and the release notes list what is fixed.
- E18-C10 [manual]: In the installed v0.2.2, the owner deletes an empty project, sees a project with chats refused, deletes a chat from the sidebar menu, and gets a useful answer from a chat that fetches a web page and runs a web search.

## Out of scope
- New features.
