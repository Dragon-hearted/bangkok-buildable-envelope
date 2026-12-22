# S8 validation, cycle 4: hardening and client polish (HEAD 2e99b4d + working tree)

**Verdict: PASS** (0 critical, 2 warnings). The cycle-3 critical C1 is fixed for an ordinary drag in dev and in the production build. One narrow leftover (W1) needs a second-button click during a drag.

Probe scripts, logs and screenshots: `/var/folders/2q/q1xhbxx57yg0kwhlrhk4yx7h0000gn/T/s8-validate4.leB78psS6F/`.

## Checks

1. [x] `typecheck` clean; 239 tests in 26 files; build OK; `playwright test` 51 passed (exit 0, each step under `alarm 900`). Bundle: 575,236 bytes gzip -9 per file of `dist/assets` (575,525 for all html/css/js in `dist`); builder says 575,168. Under 2 MB either way.
2. [x] C1, dev and `vite preview`, "Corner plot" demo. A corner released over the sidebar, results card, legend, and past the top, bottom, left and right of the window, then hovered: plot, `getResult()` and card unchanged, designs not stale, max floor area, area and floor counts on screen match `getResult()`, 0 page or console errors. The cycle-3 probes (`c10`, `c11`, `c13`) agree: release then hover moves nothing on dev and prod, and the same `c11` probe still shows the stuck corner on a copy of HEAD.
   - Whole-plot drag released over the sidebar: unchanged on hover.
   - Midpoint drag released over the sidebar (zoomed in): 5 corners, unchanged on hover. See note 2 for the unzoomed case.
   - Draw in progress with the pointer leaving the map and the window: 4 corners, numbers right. A map drag mid-draw released over the sidebar: the draw carries on and finishes with 4 corners.
3. [x] Regressions from capture, dev and prod, after a pan released on the map and after one released over the sidebar: edge number buttons on/off, floor stepper and reset, Mark roads radio, 4 of 4 edge clicks toggle without changing the plot, width field, right-click corner delete, demo button, text selection in the sidebar. Pan, wheel zoom (x1.52), right-drag rotate (14.4 deg), right-drag and ctrl-drag pitch all change the view; the plot is unchanged. Drawing by clicks works.
4. [x] Earlier break lists rerun: `c3`, `c4`, `c5`, `c7` to `c11`, `c13` and the cycle-1/2 probes (bad inputs, 40-corner cap and delete at the cap, demos, W5 widths, W6 map failure, previews). 121 pass, 1 fail, 0 runs with page or console errors. The one failure is the probe itself: on the production server it imports `/src/map/hiddenBuildings.ts`, which only the dev server serves (it passes in dev).
5. [x] `shasum -c` against the cycle-3 checksums: only `DECISIONS.md`, `e2e/break.spec.ts` and `src/map/plotDraw.ts` differ, so `src/core` and `package.json` are as in cycle 3. The grep over `src` and `e2e` finds nothing.
6. [x] All 13 regenerated `s8-*.png` screenshots opened (`s6-selected-b.png` not opened): no overlap, cut-off panel text apart from the scrolling sidebar, or unclear message.
7. [x] Builder's claim "the 4 release tests failed before the fix": confirmed on a temp copy without the capture line (4 failed; the gesture test passes either way).

## Warnings

- **W1. A right-click during a drag still leaves the corner stuck if the left button is then released off the map.** `src/map/plotDraw.ts:80-87`. Pre-existing at HEAD (there a plain release off the map is enough), so S8 narrows it but does not close it.
  - Repro: drag a corner, click the right button while holding, move over the sidebar (or out of the window), release the left button, hover the map: the corner follows the mouse.
  - Cause seen in the event log: `contextmenu` mid-drag is followed by `lostpointercapture` with the left button still down, so the release goes to the panel.
  - A later click on the map frees it; releasing over the map is fine; no errors; the numbers follow the plot shown. Same in dev and prod. Headless Chromium only, synthetic mouse.
  - Recapturing in a `lostpointercapture` handler (with `setTimeout`) did not fix it on a temp copy. A likely route, untried: in `pointermove`, when `dragging` and `!(e.buttons & 1)`, end terra-draw's drag.
- **W2. Scratch files** `scripts/data/explore*.py` (5, untracked): still there; leave them out of the S8 commit.

## Notes (not counted)

1. With capture, a corner dragged past a panel or the window edge now follows the pointer and can be left out of sight under a panel (at HEAD it stopped at the edge). Panning brings it back. Where the move was refused, the corner stays at the last good shape with the message.
2. On the demo corner plot at its default zoom, edge 1's midpoint is about 43 px from a corner: a drag toward that corner moves the corner and adds nothing. The same midpoint dragged away, or zoomed in, adds one. This is the cycle-3 note (terra-draw pick distance).
3. Loading a demo while Mark roads is on switches back to Edit corners (radio and map agree).
4. "default width for a unclassified road" reads wrong (`src/ui/RoadEdgesPanel.tsx`, `HOW.class`); the same text is at HEAD.
5. Not checked: Safari, Firefox (the cached browser builds do not match this Playwright) and a headed browser with a real mouse.

## Side effects

The only project file written is this report (checksums and `git status` compared before it). The suite rewrote the gitignored `e2e/screenshots/`, `dist/` and `test-results/`. Temp copies are in the temp folder with `node_modules` symlinked; no git worktree was added. All servers I started are stopped.
