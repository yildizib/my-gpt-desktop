---
id: T04
epic: E10
title: HTML and markdown preview of code blocks
status: created        # created | in_progress | blocked | completed
issue: 65
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A code block in `html` or `markdown` can be seen as the page or the formatted text it describes, next to its source, without any risk to the app.

## Acceptance criteria
- E10-C22: An `html` block has a "Code" and a "Preview" switch; the preview shows the page.
- E10-C23: The preview runs in a sandboxed frame that cannot run scripts, reach the app or its data, open windows or submit forms.
- E10-C24: The preview cannot load anything from the network: images, styles, fonts and frames from other addresses are blocked, and an image given inline as data is shown.
- E10-C25: A `markdown` block has the same switch and shows the formatted text.
- E10-C26: A link in a preview does nothing inside the frame.
- E10-C27: The preview height fits its content up to a limit, and then scrolls.
- E10-C28: A preview is drawn only after its block is complete.
- E10-C29 [manual]: A real HTML page from an answer previews correctly and a script in it does nothing.

## Notes
The Code and Preview switch is one shared component that T02 and T03 use too, so build it here or in T01 first and reuse it.

## Out of scope
- Running scripts in the preview, even on request.
