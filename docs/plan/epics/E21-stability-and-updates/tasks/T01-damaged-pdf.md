---
id: T01
epic: E21
title: Prove and fix the crash on a damaged PDF
status: done
issue: 139
branch: feature/139/damaged-pdf-crash
pr: 15
---
## Goal
A PDF that makes the reader panic is refused with a reason, also in the program the user installs.

## Acceptance criteria
- E21-C1: A PDF that makes `pdf-extract` panic is refused with "this PDF is damaged and cannot be read".
- E21-C2: The same file, read by a program built with the release profile, gives the same message and the program goes on.
- E21-C3: After a panic in one command, the next command still reads and writes the database.

## Out of scope
- Stack overflow, used-up memory and very slow files; they are only reported.

## Notes
Steps:
1. Find or build a small PDF that makes `pdf-extract` 0.12.1 panic (damaged fonts, encodings, page trees). It is generated in the test, or a synthetic fixture, never a real document.
2. Red first: `src-tauri/examples/read_pdf.rs` reads the file through `attachments`, and a gate test (`tests/gate/e21-damaged-pdf.test.ts`) runs it with the release profile. With `abort` the program must end there. If it does not, the risk is not real: stop and report.
3. Set `panic = "unwind"`; the gate test turns green. Write the program size before and after into this file.
4. A panic while a lock is held leaves a poisoned `Mutex`: check every `.lock()` outside tests for C3.
5. If no file can be found that panics, C2 uses a forced panic in the example, and this is said in the pull request.

## Result
- A synthetic file (`tests/fixtures/damaged-panics.pdf`, a tiny PDF with damaged keys, found by mutating a generated PDF) makes `pdf-extract` panic. With `panic = "abort"` the release program ended (exit 134): the risk was real. With `panic = "unwind"` it refuses the file and goes on.
- Program size (release binary, before to after): 11,189,792 to 13,123,984 bytes (+17%).
- C3: every database and stream lock in `commands.rs` now goes through `unpoisoned`, so a panic while a lock is held no longer blocks the next command.
