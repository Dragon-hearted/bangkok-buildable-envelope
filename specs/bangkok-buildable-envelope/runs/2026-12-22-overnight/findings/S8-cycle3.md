# S8 validation, cycle 3: hardening and client polish (HEAD 2e99b4d + working tree)

**Verdict: FAIL** (1 critical, 2 warnings). The cycle-2 findings C1, W1, W2, W3 and W4 are fixed. The critical one is older than the cycle-3 rework: it also happens on HEAD.

Probe scripts, logs and screenshots: `/var/folders/2q/q1xhbxx57yg0kwhlrhk4yx7h0000gn/T/s8-validate3.CAaEmwUo6J/`.

## Critical

**C1. Release a corner drag over a panel and the corner stays stuck to the mouse.** `src/map/plotDraw.ts:74` (the window `pointerup` handler) ends the app's drag, but terra-draw never gets the `pointerup`: it listens on the map canvas, and a mouse released over the sidebar, results card or legend goes to that element.

Repro (square or "Corner plot", one road edge): drag a corner, move over the sidebar, release, then move the mouse over the map with no button held.
- The corner follows the pointer. The plot and every number change on hover (high-rise height on the demo corner plot: 113, 140, 300, 0 m).
- On a slow 40-corner plot, hovering also brings back "Updating after the drag" and marks the designs stale until the next click.
- Seen in the production build (`ghost-*.png`, `c11.log`, `c13.log`) and on a copy of HEAD, so it dates from an earlier slice. A release over the map is fine.
- Releasing outside the window behaves the same in headless Chromium; I did not check that in a headed browser.
- No page or console error. Cycle 2 checked only the state right after release, not a later hover.

Smallest fix, in `createPlotDraw`:
`map.getCanvas().addEventListener('pointerdown', (e) => map.getCanvas().setPointerCapture(e.pointerId));`
Tried on a temp copy: release over the sidebar or off the window then hover leaves the plot unchanged (6 cases, 0 errors). I did not run the full suite with it. Add an e2e case: drag a corner, release over the sidebar, hover, plot unchanged.

## Checks

1. [x] `typecheck` clean; 239 tests in 26 files pass; build OK; `playwright test` 46 passed. Bundle: 575,116 bytes (gzip -9 per file of dist/assets; builder says 575,184), under 2 MB.
2. [x] Cycle-2 C1, dev (5291) and `vite preview` (5292), 26 probe runs: 0 page errors, 0 console errors.
   - 39/40 half disc: add by midpoint, right-click delete, hover, corner drag, midpoint back to 40, then 5 quick add/delete rounds: counts right.
   - Loaded 40-corner jagged and half disc: delete and drag, no errors. Zoomed in, delete then midpoint re-add 5 of 5 (39, 40).
   - Delete down to 3: a 4th delete leaves 3, no error. Draw over a plot: 4 corners. Escape mid-draw: no plot. Mouse bow-tie: refused with the message, then a valid plot.
3. [x] Deferred calls. `afterEvent` has the `destroyed` guard; the finish callback returns if the feature is gone; `scheduleSync` coalesces, so two syncs cannot run out of order. Same-tick races (delete, draw finish and mid-drag, each followed by demo load or Draw plot): right plot, no error, not stale; the demo plot comes out exact.
4. [x] W1: mid-drag both cards have `stale` and `aria-busy=true` (opacity 0.55) with their notes; both clear on release over the map; `getResult` and card text equal a fresh page's. (But see C1 for release over a panel.)
5. [x] `git diff HEAD -- src/core` is `opts.designs`, strings and tests. No plan id in the DOM on 3 demos x 3 types; the bundle's only `N1` hits are minified names.
6. [x] Cycle-1/2 probes rerun (dev, 20 passed): demos inside the zone, odd rings, 200/41 refusal with 0 computes, rapid switching, rules-off card note and reset on demo load, width typing and comma decimals, W6 blocked style / tiles / all OpenFreeMap, hosts only local + tiles.openfreemap.org, hidden buildings.
7. [x] 10 `s8-*.png` screenshots opened (s6-selected-b.png not opened): no overlap or cut-off at 1280x720, messages clear, `s8-bad-plot.png` now settled. Looks ready for a client apart from C1.
8. [x] package.json and lockfile unchanged; the grep over src and e2e finds nothing.
- Extra: the new cap-delete e2e test does catch the regression (put the direct `syncMidpoints()` back on a temp copy: it fails with "No feature with this id").

## Warnings

- **W1. No test releases a drag outside the map**, which is why C1 passed the suite (`e2e/break.spec.ts`).
- **W2. Scratch files** `scripts/data/explore*.py` (5, untracked): leave them out of the S8 commit.

## Notes (not counted)

- When corner and midpoint handles are closer than about 40 px on screen, a midpoint drag can grab a neighbouring corner or add nothing; zooming in fixes it (terra-draw pick distance).
- In dev only, a scripted midpoint drag with no pause right after a right-click delete once moved a corner instead of adding one; with a 100 ms pause, and in the production build, 8 of 8 added.
- At 3 corners a right-click delete does nothing and says nothing.

## Side effects

The only project file written is this report (checksums and `git status` compared before it). The suite rewrote the gitignored `e2e/screenshots/`, `dist/` and `test-results/`. Temp copies live in the temp folder, with `node_modules` symlinked. All four servers I started are stopped.
