# S12 Navigation help and mobile: validation, cycle 2

**Verdict: PASS.** 0 critical, 2 warnings (both minor, outside the listed sizes or a corner state). Uncommitted tree over HEAD 7aaf1f7. Checked 23 Dec 2026.

## Commands (copy of the tree without any `.env*` file)

- `npm run typecheck && npm test && npm run build && npx playwright test`: exit 0; 29 files and 271 unit tests; 113 e2e passed, 1 skipped.
- `npm audit`: 0 vulnerabilities.
- Own probes: `~/.claude-tools/jobs/25ff326f/tmp/v12c2/dev/probes/`, log `../probes.log`, screenshots `.../v12c2/shots/`. Dev servers on 5186 (work) and 5187 (HEAD export) stopped. Headless Chromium with touch emulation; no real device or Safari. Photoreal only through the spec's test-key build.

## Cycle 1 findings

| # | Result | Evidence |
|---|---|---|
| C1 | FIXED | 390x844, 360x740, 375x667, 320x568, plus 700x520 and 760x501: empty, sheet open, plot loaded, open again, folded again give no overlap and no visible button that a tap misses. `s12-expanded`, `s12-collapsed` and `s12-photoreal-phone` screenshots are clean |
| W1 | FIXED | 568x320 and 667x375: opened card is one column, nothing clipped on the left, scrolls; no attribution overlap (see N2) |
| W2 | FIXED | No banner overlap at 761, 768, 900, 1024, 1199, 1200 px; HEAD at 768x1024 has 62x31 on both sides |
| W3 | FIXED | Touch is the first section at 390x844, 360x740, 568x320; still last on desktop |
| W4 | FIXED | 1280x501, 1280x530, 1000x501, 800x600: legend clear of the view buttons (legend 119 px at 501 tall) |
| W5 | FIXED | See below |

### W5 probes (1280x800, 8-corner demo)

| Action | Plot | Camera |
|---|---|---|
| Left-drag corner; left-drag midpoint | changes (as before) | unchanged |
| Right-drag corner; Ctrl+drag corner; right-drag midpoint | unchanged | rotates |
| Right-click corner | 8 to 7 corners | unchanged |
| Right-click with 1 px jitter | unchanged (counts as a drag at that movement, not a delete) | unchanged |
| Ctrl+click corner, with and without an extra `contextmenu` event (macOS) | unchanged: handled as a left click, not a delete | unchanged |
| Right release over the sidebar or outside the viewport, or `pointercancel`, then left-drag | the left-drag moves the corner | unchanged |
| Hover afterwards | unchanged | unchanged |

`turning` cannot stick: every canvas `pointerdown` sets it again, and terra-draw only reaches `onDragStart` after a `pointerdown`. No console or page errors. Real macOS Ctrl+click was simulated, not run on a physical browser.

## Critical

None.

## Warnings

### N1. Very short portrait windows 320 px wide still overlap
Sheet folded, no plot: 320x520 attribution over view buttons 88x9; 320x501 88x28 (Back to plot and Help not tappable); 320x460 (side layout) buttons under the sheet and attribution, 88x117, all 8 not tappable (`shots/s-320x460.png`). 375x548 and 360x640 are clear. Only small old phones with browser bars reach this. Fix if wanted: at `(max-width: 360px) and (max-height: 540px)` hide the view controls, or lay them out wider.

### N2. At 568x320 the legend opened next to an open results card shows only its header
`shots/568x320-results-legend.png` and `e2e/screenshots/s12-landscape-small.png`: "LEGEND" is open with no visible entries. With the card folded it is usable. Fix if wanted: give the open legend a minimum height there, or fold the card when the legend opens.

## Notes (not counted)

- The attribution covers the sidebar's lower edge by 8 px at 761 to 1024 px wide; HEAD does the same.
- `scripts/data/explore*.py` are untracked and not part of S12; keep them out of the commit.
