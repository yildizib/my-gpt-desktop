---
id: T01
epic: E14
title: Scan extracted text for private values
status: completed
issue: 88
branch: feature/88/scan-text
pr: local (fast-forward into develop)
---
## Goal
Find private values in the text of a file with the code filter, the rules and, when available, the local model.

## Acceptance criteria
- E14-C1: The code filter and the masking rules scan the whole extracted text and report the findings by kind with a count and the places in the text.
- E14-C2: When Ollama is available it scans the text in parts and adds its findings; a part that fails or times out is skipped and the scan still finishes.
- E14-C3: A long file shows progress and the scan can be cancelled.
- E14-C4: The scan runs only while masking is on and never sends anything off this computer.

## Out of scope
- The dialog (T02).
