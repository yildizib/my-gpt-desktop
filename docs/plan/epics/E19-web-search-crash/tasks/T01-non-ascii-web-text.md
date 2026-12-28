---
id: T01
epic: E19
title: Read web text with non-ASCII letters after "&"
status: completed
issue: 129
branch: hotfix/129/bug-web-search-crash
pr: 4
---
## Goal
`web_search` and `web_fetch` read pages in any language without a panic.

## Acceptance criteria
- E19-C1: Text where a letter of more than one byte follows an "&" (Turkish, Japanese, emoji) is read unchanged in search results and pages, without a panic; known entities are still decoded.

## Out of scope
- More named entities.
- The panic setting of the release build.
