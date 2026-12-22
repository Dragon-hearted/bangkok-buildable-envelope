# S8 validation, cycle 2: hardening and client polish (HEAD 2e99b4d + working tree)

**Verdict: FAIL** (1 critical, 5 warnings). C1 (the 200-corner freeze) and W1, W2, W4, W5, W6 are fixed. The fix for C1 added a new uncaught error.

Probe scripts, logs and screenshots: `/var/folders/2q/q1xhbxx57yg0kwhlrhk4yx7h0000gn/T/s8-validate2.byLN6CyNCe/`.

## Critical

**C1. Right-clicking a corner off a 40-corner plot throws uncaught errors from then on.** `src/map/plotDraw.ts:154` calls `syncMidpoints()` inside terra-draw's `change` handler. At the 40 to 39 step it runs `deselectFeature` / `selectFeature` (`plotDraw.ts:115-127`) while terra-draw is still handling the delete, and leaves it holding ids of removed handles.

Repro: load any 40-corner plot, right-click one corner (the hint at 40 corners says to do this), then move the mouse.
- Hovering alone: 63 page errors, `No feature with this id (...), can not get geometry copy`.
- One corner drag: 10 errors, adds `can not update geometry`. A midpoint drag: 10 more.
- Same in the dev server and in the production build (`vite preview`).
- The midpoint handles the code meant to bring back do not work: a midpoint drag on a long straight edge stays at 39 corners.
- HEAD under the same steps: no errors. This is new in S8.

The plot still moves on a corner drag, so the page is not frozen.

Smallest fix, at `plotDraw.ts:154`: `setTimeout(syncMidpoints, 0);`. I tried it on a temp copy: 0 errors in all four repro variants, and the midpoint drag then goes 39 to 40. Add an e2e case: at 40 corners, right-click delete, drag, midpoint drag back to 40, no page error.

## Checks

1. [x] typecheck clean; 238 tests in 26 files pass; build OK; `npx playwright test` 45 passed. Bundle: gzip -9 per file of dist/assets = 574,967 bytes (as claimed).
2. Probes
   - [x] (a) 200 and 41 corners, with and without a plot: refused in 4-28 ms with the stated message, 0 computes. The only long task (52 ms) was in the first case, right after page load.
   - [x] (b) 40-corner jagged, 4.3 ha: longest main-thread task 274 ms on load, 93-132 ms across corner drags (the release compute). Mid-drag: card says "Designs update when you let go", `aria-busy=true`. After release (normal, over the sidebar, off the window): not stale, designs and envelopes equal a fresh page's compute for the same ring and road marks. Escape mid-drag: not stale. PERF_GPU=1, one worker: 57 fps on this plot, about 60 on the demos.
   - [x] (b) midpoints: 39 to 40 by drag and by click, no error; at 40 no 41st corner.
   - [ ] (b) right-click delete at 40: C1 above.
   - [x] (c) W1: rules off then each demo: 0 disabled rules, no preview note. With rules off the card says "Preview: N rules off" and names them.
   - [x] (d) W5: 1,5 = 1.5; 12,5 = 12.5; " 12 " = 12; 100 = 100; "1,5,0", "12 m", "1e2", "-5", "0", "100,1" are "Not usable".
   - [x] (e) W6: blocked style or all OpenFreeMap: "The map did not load. The map tiles could not load...", raw AJAXError only in `title`. Blocked .pbf: tile notice.
   - [x] (f) cycle-1 probes rerun: demos inside the zone with no warnings, odd rings, rapid switching and 30-load burst, width typing, draw over / Escape / bow-tie, hidden buildings, W7: as before.
3. [x] Core. `git diff HEAD -- src/core` is `opts.designs`, strings, and tests. HEAD core against current core on 3 demo and 20 random inputs (317 floors): 0 non-string differences. With `{}`: identical. With `{designs}`: designs passed through, every other key identical. No AS or N id in the DOM text, titles or aria labels on 3 demos x 3 types. See W2 for unrendered ones.
4. [x] Tests: expected values are written out, or hand-computed (massingInset). `break-webgl.spec.ts:11` is a literal message pattern anchored at the start only (no `$`). The "Failed to load resource" allowance is limited to the failure-state block. See W3.
5. [x] Screenshots (s6-selected-b.png not opened). No orange streaks on massing walls (demos, tiles-failed, data-error, outside-zone). No overlap or cut-off at 1280x720 in the card, legend, banner or notices. Apart from C1 it is ready to show a client.
6. [x] package.json and lockfile unchanged; the grep for access key, .secrets, gmail and the name in src and e2e finds nothing; requests go only to the local origin (incl. /data) and tiles.openfreemap.org.

## Warnings

- **W1. Sidebar design cards are not marked mid-drag** (`src/ui/Sidebar.tsx:88`). The results card says designs are waiting, but the sidebar cards (GFA, checks, floor table) keep the pre-drag values with no mark until release. Pass `designsStale` through, or dim that section.
- **W2. Plan ids remain in three rule `summary` strings** (`src/core/rules/data.ts:147,240,301`: "plan N7", "AS2", "AS5"). No UI code renders `summary`, so nothing shows today, but they ship in the bundle. Remove them.
- **W3. Test gap:** no case deletes a corner at the 40 cap, which is why C1 passed the suite (`e2e/break.spec.ts:270-298`).
- **W4. `e2e/screenshots/s8-bad-plot.png` is taken before the map settles** (`e2e/break.spec.ts:182`): old massing, new labels, no outline. The app itself settles correctly (checked after 5 s). Add `settle(page)` if the picture is used as evidence.
- **W5. Scratch files** `scripts/data/explore*.py` are still untracked in the tree; leave them out of the S8 commit.

## Side effects of this validation

No project file changed except this report (`git status` compared before and after). Running the suite rewrote the gitignored `e2e/screenshots/` and `dist/`. All servers I started are stopped.
