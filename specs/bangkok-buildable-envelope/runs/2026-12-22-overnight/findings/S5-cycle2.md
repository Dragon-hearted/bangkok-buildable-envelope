# S5 validation, cycle 2: live envelope on the map

Date: 2026-12-22. HEAD cca8d1d, S3 to S5 uncommitted. Read-only check.

## Verdict: PASS (0 critical, 3 warnings)

C1, W1, W2 and W5 are fixed and checked by own probes. W3 and W4 stay deferred to S8; W6 is not a defect.

## Warnings (none blocks)

- W7. A typed width keeps the old pre-filled road name after the plot moves (src/state/roadEdges.ts, withEstimate,
  line 32). Type 12, move the plot 48 m: Road still reads "Sukhumvit Road", the line under it reads "Entered by you
  (map data: Soi Sukhumvit 20, 6 m)". This is the builder's stated design and the check asked for it, and the text
  beside it is current, so not counted as a stale value. The engine also groups roads by that name and prints it in the
  high-rise access reason (src/core/envelope.ts:123). Option: keep only the width and let an untyped name follow.
- W8. The top hint in src/ui/PlotPanel.tsx contradicts Mark roads mode: it still says to drag a corner or midpoint
  while corner editing is paused (visible in s5-road-edge.png).
- W9. Small e2e gap: no test asserts that a map click in Edit corners mode marks nothing. It passes in the probe.
  The midpoint drag is covered by e2e/s1.spec.ts:108.

## Checks

1. Typecheck: exit 0. Unit tests: exit 0, 20 files, 196 tests. Playwright s1 and s5: 9 passed, exit 0. Each under a
   600 s limit.
2. Own probes (scratch folder s5-validate: probe, probe2, probe3 spec files), no console or page errors:
   - (a) C1: plot moved 40, 48, 60 m by mouse corner drags and back. Away: panel and getResult() show Soi Sukhumvit 20,
     6 m, class; setback 2 to 3 m, high-rise 120 to 0 m. Back: Sukhumvit Road, 21 m. Names and widths agree with my own
     nearest-road calculation. Distances exceed my unfiltered ones only where part of Soi 20 is inside the edge.
     The cycle-1 stale sequence now gives an unnamed service road, 4 m, 27.4 m; Soi 20's outer part is 28.5 m, so that
     is correct. The missing case is covered by the store test and e2e test 2.
   - (b) Typed 12 stays when moved; the map data text updates both ways. A typed name stays while the width follows.
   - (c) Mark roads: exact midpoint of all 4 edges toggles on and off, 4 corners stay; corner drag changes nothing.
     Edit corners: midpoint drag gives 5 corners; a click at 25% adds and marks nothing; corner drag works after 4 mode
     round trips. Edge number buttons work in both modes.
   - (d) Shallow plots (40%, 20%, 60% depth): the rear edge takes Soi Sukhumvit 20 (22.9, 28.2, 17.6 m, behind the
     plot), never Sukhumvit Road, though that is 16 m across the plot at 20%.
   - (e) No plot and while drawing: the switch is not shown; Draw plot from Mark roads mode leaves no plot, road mode
     off, and the new drawing works. No throw.
   - Cycle-1 probes again: vertex drag updates with no reload; compute median 0.45 ms, max 0.8 ms; zone partial and
     outside correct; Phrom Phong 7.78 m equals my own; bad widths stored as missing; every rule switch restores.
   - Extra: a corner added on a road edge with a typed width gives two road edges, both 12 m.
3. New tests: expected values come from constructed metric geometry or literals. The real-data literals (Sukhumvit
   21 m; Soi Sukhumvit 20, 6 m after 40 m) match my own calculation. e2e computes the nearest Sukhumvit segment itself;
   the auto error fixture applies to all three S5 tests. Minor: the 2 ms timing assert in nearestRoad.test.ts depends
   on the machine.
4. Acceptance criteria: (1) width, type, vertex update envelope and panel with no reload: PASS. (2) a rule switched off
   visibly changes the envelope: PASS. (3) Playwright covers plot, road edge, type, width, panel asserts, screenshots:
   PASS. S1 e2e passes.
5. Screenshots, all seven opened:
   - s5-road-edge: Mark roads on, blue edge "1 Sukhumvit Road, 21 m", no corner handles, both envelopes, inside banner.
   - s5-closeup: stepped ordinary and tapering high-rise envelope on the plot, road edge label.
   - s5-edge-moved: plot shrunk to a 200 m2 strip, Soi Sukhumvit 20, 6 m in panel and label, handles back.
   - s5-type-width: Office, width 12, "Entered by you (map data: Sukhumvit Road, 21 m)".
   - s5-rule-off: high-rise setback "Off in preview", high-rise envelope reaches the plot edges.
   - s5-overview: envelope among buildings, zone line, stations, envelope panel (max 101 m) and legend.
   - s5-missing-width: orange missing-width card, "1 road"; envelope mostly hidden by a building (W3, deferred).
6. git status: src/core is untracked, so git cannot show changes. By modification time, no src/core file changed after
   the cycle-1 report, and the cycle-2 edits are all later than it.

No server left running (port 5183 free). The other validator's test processes were not touched. No project file edited
other than this report; the e2e run rewrote the gitignored screenshots.

A pre-tool hook refused two of my shell commands (rule name: indirection-hiding-destructive-command). The first held a
needless deletion of an empty scratch file, which I dropped before reissuing. The second held read-only checks and this
report; I ran the checks separately and wrote the report in plainer text. No hook was disabled.
