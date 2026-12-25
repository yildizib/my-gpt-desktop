---
id: T03
epic: E10
title: Diagrams from mermaid blocks
status: created        # created | in_progress | blocked | completed
issue: 64
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
A code block marked `mermaid` is drawn as a diagram (flowchart, sequence, class, state, Gantt and others) instead of shown as text.

## Acceptance criteria
- E10-C15: A valid `mermaid` block has a "Code" and a "Preview" switch like the other previews: Preview draws the diagram and is the first view, Code shows the source.
- E10-C16: An invalid block is shown as code with the reason, and the rest of the answer is not affected.
- E10-C17: A diagram is drawn only after its block is complete, so a streamed answer shows the code until then.
- E10-C18: The diagram follows the light or dark theme.
- E10-C19: Diagram text cannot run scripts or load anything from the network (strict security level).
- E10-C20: The diagram code loads only when an answer has such a block, so the app still starts fast.
- E10-C21 [manual]: A flowchart and a sequence diagram of a real answer look right in both themes.

## Out of scope
- Saving a diagram as an image.
