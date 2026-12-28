---
id: T02
epic: E18
title: Web access tools (web_fetch and web_search)
status: completed
issue: 126
branch:
pr: local (hotfix branch, merged into main and develop)
---
## Goal
The model can read a web page and search the web through two built-in tools that run in the Rust core, without an API key, under the same approval and masking rules as SSH and MCP.

## Acceptance criteria
- E18-C4: `web_fetch` downloads an http or https page, turns HTML into readable text and cuts it to a size limit; other schemes are refused.
- E18-C5: `web_fetch` and `web_search` refuse addresses on this computer or the local network (localhost, private, link-local and loopback ranges), also when a host name resolves to one.
- E18-C6: `web_search` returns titles, links and snippets from DuckDuckGo's HTML page by default, and from a SearXNG address when the user set one.
- E18-C7: Web access is off by default; the Tools tab turns it on and sets the optional SearXNG address; when it is off the model is not offered the tools.
- E18-C8: Each call waits for the user's approval like the SSH tool, sends the arguments as the model wrote them (placeholders are not replaced by real values), and the text that comes back is masked before it reaches the model.

## Out of scope
- JavaScript-rendered pages, logins, cookies, downloads of files other than text and HTML.
- Paid search APIs.

## Notes
This work was done on the shared hotfix branch of #125, `hotfix/125/delete-project-and-chat`. The `branch` field is empty because the audit accepts only a branch that carries this sub-task's own issue number (owner decision, 2026-12-29).
