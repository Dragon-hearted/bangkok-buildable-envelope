# S13 validation, cycle 2: envelope edges and design tint

**Verdict: PASS** (0 critical, 3 warnings). Validated 2026-12-23, worktree `/Users/devanshurana/.claude-tools/jobs/25ff326f/tmp/wt/envelope` (base d9ed8f6, uncommitted). C1 from cycle 1 is fixed.

## C1: fixed
At the default camera (sukhumvit and corner, designs A and B, my cycle-1 script re-run) every high-rise contour is a closed floor outline. The rings stack and taper toward the road setback, so the high-rise envelope reads as one sloped volume. No loose ledge lines remain. The photoreal fixture (`s13-shots/final-photoreal-massing-A.png`, the builder's shot) reads the same way. Design A massing is clear orange. No z-fighting seen in stills.

Shots: `/Users/devanshurana/.claude-tools/jobs/25ff326f/tmp/s13val/c2-{def,top}.png` (montages) and `c2-<demo>-<A|B>-<def|top>.png`.

## Warnings (not blocking)
- **W1. Drag cost in the worst case.** 38 computes against 48 without rims in 3 s on jagged-40 (4.3 ha, 40 corners), about 79 ms against 63 ms per update. Builder's figures, not rerun. Judgement: acceptable for a client tool. fps is the same (22), the demos run at 58.7 to 60 fps, and the case is far larger and more complex than the demo plots. It is about 21% fewer updates, so do not describe it as free.
- **W2. Top view is busy.** The rings' near-parallel sides still draw diagonal lines across the orange massing and, by perspective, past the plot edge. They are closed contours of the real slope and the massing stays readable, but it looks like hatching at first glance. If it matters later: a wider contour spacing, or contours hidden near top-down.
- **W3. No vertical edges.** At the default camera the upper part reads as a stack of floor outlines more than a solid; the faces at 0.08 opacity add little. With design B shown, the near sides of the rings cross in front of the tower, which is expected for an enclosing outline.

## Checks

| Check | Result | Evidence |
|---|---|---|
| High-rise envelope reads as one outlined shape | PASS | c2-def montage; W2, W3 |
| No loose lines, z-fighting | PASS | Stills only; flicker in motion not checked |
| Design A massing true orange | PASS | Hue 38.9 bare, 41.7 through the envelope; B 39.0 and 37.2 |
| `envelopeEdges.test.ts` | PASS | 7 of 7 |
| `e2e/envelope-edges.spec.ts` (ports 5451, 5460) | PASS | 3 of 3; high-rise rim pixels 3785 (threshold 3000; stripes gave about 1850) |
| Drag cost (W1) | ACCEPT | Judgement only |
| `npm run typecheck && npm test` | PASS | typecheck exit 0; 278 of 278 unit tests |
| Merge with main b61e602 | PASS | `git merge-tree --write-tree` clean for HEAD (tree 3d489dc) and for a temporary commit of the uncommitted files (tree f14e2a2), so the change itself is covered |

Notes: the temporary commit used a separate index; it left only unreferenced objects, and the branch, index and worktree status are unchanged. The e2e run rewrote its own screenshots in `e2e/screenshots/`. `s6-selected-b.png` was not opened. The full e2e suite was not rerun in this cycle. No servers left on ports 5451 to 5499.
