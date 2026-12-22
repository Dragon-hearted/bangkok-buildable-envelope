# S11 Drawing recovery: independent validation, cycle 2

**Verdict: PASS.** 0 critical, 1 warning. All four cycle-1 warnings are fixed. The new warning comes from the W1 fix and needs a mouse and a finger in the same drawing. Uncommitted tree over HEAD 48636c1.

## Commands (on a copy of the working tree without any `.env*` file)

- `npm run typecheck && npm test && npm run build`: pass. 29 files, 271 unit tests.
- `npx playwright test`: 83 passed, 1 skipped, exit 0.
- `npm audit`: 0 vulnerabilities.
- `git diff --stat package.json package-lock.json`: empty.
- Own probes: `~/.claude-tools/jobs/25ff326f/tmp/v2-work/p2/{c2,c3,c4}.spec.ts`, against a dev server on 5197 (stopped afterwards). No console or page errors. Headless Chromium with touch emulation, no real device. Temporary edits to `plotDraw.ts` for control runs were made in the copy only.

## Critical issues

None.

## Warnings

### N1. On a device with a mouse and a touch screen, a far tap can close the plot and drop the tapped corner

- **Evidence:** probe c3. Three corners by mouse, then either leave the canvas (for the sidebar, say) or rest the pointer near the first corner, then finger-tap at (900,500), about 230 px from the first corner and 130 px from the last. The plot is accepted as a **triangle** at once. Events were only `down:touch` and `up:touch` at (900,500).
- **Cause:** the new tap-close check in `drawValidation` (`src/map/plotDraw.ts`) measures `path[placed]`, which is terra-draw's preview point, not the tap. After a mouse move, terra-draw does not move the preview to the tap (`mouseMove` is true). After `unstick`, or a hover near the first corner, the preview sits on the first corner, so the distance is 0.
- **Control:** with the tap-close branch switched off, the same steps keep 4 corners and the drawing stays open. With the hover elsewhere, or with touch only, the far tap adds a corner.
- **Related, older behaviour:** in the same mixed case terra-draw commits the old hover point as the new corner, not the tapped point.
- **Fix (tried in the copy, both problems gone in all 5 cases):** in `pressed`, for a non-mouse primary pointer while drawing with at least 1 corner, move the preview to the tap before terra-draw handles it, with `polygon.onMouseMove(...)` at `e.clientX/Y` minus the canvas rect (as `unstick` does). Add a test: mouse corners, leave the canvas, `touchscreen.tap` far away, expect one more corner at the tap.

## W1 to W4

| # | Result | Evidence |
|---|---|---|
| W1 close distance | Fixed (see N1) | 4th corner 16 px from the first: added, 4 corners, 868 m². Click 12 px from the last: added. 19 px square: 4 corners, 243 m². Mouse 5 and 9 px from the first closes; 11 px does not. Mouse 5 px with 2 placed: refused. Touch 5, 15, 21 px closes (3 and 4 placed); 23 px does not; 15 px with 2 placed: "A plot needs at least 3 corners"; with 1 placed: adds; far: adds. Mouse 15 px after touch taps does not close, so the pointer type is not stale; a touch tap after mouse clicks does. After a pinch, a mouse click 15 px away adds; after a pan, a touch tap 15 px away closes. Tap close and Finish give the same message for a crossing ring and for 69.2 m² |
| W2 Enter after a button | Fixed | Click Undo corner, Finish (accepted and refused), Cancel, and tap Undo corner: focus is on the canvas, Enter closes or does nothing. Tab then Enter and Space on Undo corner, Finish and Cancel work; focus stays on Undo corner. Space on the canvas does nothing. Enter at 0 corners shows the 3-corner message |
| W3 separate field edits | Fixed | Name and width fields, left by map click, map tap, map drag, sidebar text click and Tab: one Undo returns the first value, Redo the second. Typing "Abc" or "45" with 600 ms between keys is one step. A map drag focuses the canvas, so the blur fires |
| W4 stale refusal on redo | Fixed | Refusal, then Ctrl+Y: corner back, message gone. Undo, a different corner, Ctrl+Y: nothing added (redo dropped), so a redo cannot bring back a corner that is now refused. Restarting the drawing drops redo |

## Notes (not counted)

- By design, a finger tap within 22 px of the first corner still closes, so the cycle-1 16 px lot by touch gives a triangle (440 m²). README Known limits says so.
- A tap twice on the same spot with 3 or more corners finishes, like a double-click.
- A width typed past the accepted maximum ("345" from empty) leaves an undo step that changes nothing visible. One Undo looks like it did nothing.
- A mouse press on the sidebar released on the map is still a click for terra-draw and keeps the last press's pointer type. Unlikely in use.
- `scripts/data/explore*.py` are untracked and not part of S11.
