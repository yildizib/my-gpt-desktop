---
id: T02
epic: E10
title: Math formulas
status: created        # created | in_progress | blocked | completed
issue: 63
branch:                # feature/<issue-no>/<short-description>
pr:
---
## Goal
Show formulas written in LaTeX syntax (`$x^2$` inline and `$$ ... $$` as a block) as typeset math.

## Acceptance criteria
- E10-C8: An inline formula between single dollar signs renders as math inside the sentence.
- E10-C9: A block formula between double dollar signs, or `\[ ... \]`, renders centred on its own line.
- E10-C10: A formula that is not valid LaTeX is shown as its source text with a short note; the rest of the answer is not affected.
- E10-C11: A dollar sign in ordinary text, such as a price, is not taken for a formula.
- E10-C12: Formulas in an answer still being streamed never leave a half-drawn formula or an error on screen.
- E10-C13: Nothing is fetched from the network (fonts and styles are part of the app).
- E10-C14 [manual]: The formulas of a real answer (fractions, sums, matrices) look right in both themes.
- E10-C14a: A block formula has a "Code" and a "Preview" switch like the other previews: Preview shows the typeset formula, Code shows the LaTeX source, and Preview is the first view.
- E10-C14b: A `latex` or `math` code block is shown as a typeset formula with the same switch.

## Out of scope
- Editing formulas.

## Notes
Owner asked for MathJax; KaTeX is planned because it is smaller and faster and reads the same LaTeX. If a formula that matters only works in MathJax, this is revisited.
