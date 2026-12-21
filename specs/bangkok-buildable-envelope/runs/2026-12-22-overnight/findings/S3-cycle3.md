# S3 validation, cycle 3: rule engine and envelope core (final cycle)

**Verdict: FAIL** (2 critical, 3 warnings). Under the cycle-3 rule, S3 is now blocked.

Validated 2026-12-22, 03:53 to 05:17, against the uncommitted S3 files on top of HEAD 2ceb21b. All probes are in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/`. Geometry, point-in-polygon, distances, areas, ข้อ 41, the plane lines, the ข้อ 46 grouping and the access test are the validator's own code. Only `compute`, `setbackPolygon`, `insetMultiPolygon` and `cutByLines` are imported from the project.

The cycle-3 check does what the builder says. It rejects every run that holds forbidden area, and the old probes are all clean. But two problems remain:

1. **`compute` can hang forever.** clipper2-js 1.2.4 `Clipper.Union` goes into an infinite loop on some keep-out sets. It happens on rectilinear plots with several notches or jogs, about 1 in 310 such plots through `compute` with default rules. A synchronous infinite loop freezes the page and gives no result and no warning.
2. **The new check cannot see missing area.** The "two agreeing runs" rule sometimes picks two runs that agree on the same wrong, smaller shape, even when a larger correct run was already found. The worst case seen is 112 m² missing (78 m² with the 6 m high-rise setback on every edge), with no warning. So the claim in DECISIONS.md (03:52) that "a wrong shape is never silent" does not hold.

## Check 1: commands

| Command | Result |
|---|---|
| `npm run typecheck` | pass (exit 0) |
| `npx vitest run src/core` | 9 files, 88 tests pass (the builder's count is right) |
| `npm test` | 9 files, 88 tests pass |
| `git diff HEAD -- package.json package-lock.json` | empty |
| `git diff HEAD --stat` | only `DECISIONS.md` (+16). No S1 file changed; no tracked file under `src/` changed. |

## Check 2: earlier probes re-run on the new code

| Probe | Cycle 2 | Cycle 3 |
|---|---|---|
| `stress` (seeds 99 and 7, 4,000 calls each) | 19 bad | 0 spurious-vertex results, 0 missing-area results. More than 2 Clipper runs: seed 99 took 29 (stepped), 39 (notch) and 1 (near-collinear rectangle); seed 7 took 30 and 36. |
| `c2notch` (4,000 plots, every band vertex) | 3 bad | 0 bad; 299,843 bands, 4,989,668 vertices; worst margin 0.000 m |
| `c2random` (600 plots, 1,346,800 samples) | 1 bad (plot 467) | 0 on every count. Same SHA-256 in two processes: `04435642…7915`. It differs from cycle 2 because plot 467 changed. |
| `p467`, `p467b` | 1,177.397 m², 2 pieces | 1,175.435 m², 1 piece. Runs: 1,175.435 / 1,197.820 (rejected) / 1,177.397 (rejected) / 1,175.433, so the first and fourth agree. |
| `grid` (#1797, #2166, #2670) | wrong | 2,297.64 / 1,489.54 / 1,236.53 m², against grid estimates of 2,297.65 / 1,489.58 / 1,236.60 |
| `c2670` | — | 3 identical runs: 1,236.53 m², max 106 m |
| `repro`, `sweep`, `jitter` | — | every value as in cycle 2 (0 / 1,440, 0 / 360, 0 / 300 at every jitter level) |
| `s3` (a)-(d), criteria 2 and 4, access | — | identical to cycle 2 apart from timing (own 20-vertex plot: median 8.74 ms) |

The builder's claims check out: stress 0 of 8,000, c2notch 0 of 4,000 and c2random 0 of 600. Those families never trigger either defect below.

## Check 3: new plot families (`c3new.probe.ts`)

**Families:**
- **multinotch:** rectilinear plots, 25-60 m, with several notches, bumps and steps on every side. Jog edges 0.2-1 m, some notches 1-3 m deep, notch widths 0.3-10 m.
- **thin:** 8-12 m wide, 75-85 m long, tapering to 8-13 m. The long sides are split into near-collinear pieces. For `setbackPolygon`, 60% of calls use setbacks that sum to the width ±0.3 m somewhere along the plot.
- **nearcol:** rectangles, L shapes and quads whose edges are split with kinks under 0.5°, including exact 0° and 1e-4° kinks and 0.2-1 m pieces.
- **splay:** rectangles with a 1.5-6 m corner splay, sometimes two. The splay is marked as part of road A, part of road B, a third road, or no road.

**Inputs:**
- Random rotation, and half the rings clockwise.
- `setbackPolygon` gets random d vectors (zeros included), uniform 2 m or uniform 6 m.
- `compute` gets one road or a corner of two roads, 6-30 m. Jog edges are marked as road or not. Rules are disabled at random: side 15%, reg33-setback 15%, road setback 10%, plane 8%, access 30%.

**What is checked:**
- every result vertex, and points every 0.5 m along every result edge (setback margin, plane margin, and inside the plot);
- 400 points per `setbackPolygon` result, and 150 points per sampled band, drawn from the plot's bounding box plus 1 m (so points outside the plot are tested too), plus targeted points in the thin plots' middle strip;
- `compute` only: overlapping pieces, band continuity, `areaM2` against the rings, closing too early (allowed points at max + 1 m), the access verdict, `geometry-check-failed` warnings, and an in-process repeat.

Counts over the batches that finished (5 seeds for `setbackPolygon`, 8 for `compute`, plus a smoke run):

| | multinotch | thin | nearcol | splay |
|---|---|---|---|---|
| `setbackPolygon` calls | 1,700 | 1,700 | 1,700 | 1,700 |
| more than 2 Clipper runs (max runs) | 326 (8) | 1 (3) | 40 (5) | 0 (2) |
| silent bad shape (vertex, edge or sample) | 0 | 0 | 0 | 0 |
| `geometry-check-failed` (flagged bad) | 1 (seed 105 #68, −0.053 m) | 0 | 0 | 0 |
| outside the plot / overlapping pieces / missing samples | 0 / 0 / 0 | 0 / 0 / 0 (191 correctly empty) | 0 / 0 / 0 | 0 / 0 / 0 |
| `compute` plots (bands) | 520 (26,111) | 520 (4,972) | 520 (33,418) | 520 (33,338) |
| bad / closes early / access mismatch / warnings / repeat differs | 0 / 0 / 0 / 0 / 0 | 0 each | 0 each | 0 each |

- Worst margin: −0.0002 m, which is grid rounding.
- The cutByLines Clipper fallback was never reached: 0 times in these 2,080 plots and in 200 axis-aligned integer plots (`c3perf2`).
- **7 of 20 batches never finished.** They were killed after 600 s. Each one hung on a multinotch input: see C2.

Sampled missing-area checks are weak, so a 10 cm grid comparison was added for retried calls (`c3paths*`) and for `compute`'s high-rise base band (`c3hrgrid`, 418 bands, 0 wrong). See C3.

## Defects

### C2 (critical): `compute` hangs: clipper2-js `Clipper.Union` never returns on some keep-out sets

- **Where:** `src/core/geo/setback.ts:73-77` (`differenceOnce`, the `Clipper.Union` of the keep-out rings). It runs on every sub-grid shift tried by `difference` (`:151-162`). `compute` reaches it through `makeBase` → `setbackPolygon` (`src/core/envelope.ts:267-269`), for both envelopes.
- **Library repro, without project code:** `hang659-union2.json` holds the 64 paths that `setbackPolygon` unions on its second shift for `hang659.json`. That input is a multinotch ring with 32 vertices and 6 m on every edge, which is the high-rise base. `Clipper.Union(paths, undefined, FillRule.NonZero)` was still running when killed at 45 s. The first shift's union of the same shapes takes 10 ms.
- **`compute` repro, default rules:**
  - `hr-hang.t1.45.json`: 34 vertices, 16 m road on the front edges. Still inside `Clipper.Union` (call 13, 68 paths) at 120 s.
  - `hr-hang.c32.398.json`: 32 vertices, 16 m road. Still inside `Clipper.Union` (call 9, 64 paths) at 120 s.
  - Every other plot in those runs took 11 ms median and 74 ms max.
- **Rate, `compute` on multinotch plots with default rules:** 1 / 50 (seed 31), 1 / 400 (seed 32), 1 / 300 (seed 41), 0 / 300 (seed 42), and 2 in about 500 (the seed batches: seed 108 #7, 10 m road, no rule disabled; seed 109 #11). That is about 5 in 1,550, or 1 in 310. My perf probe hung once more.
- **Rate, `setbackPolygon` with 6 m on every edge (always the high-rise base):** 3 / 400 (`hr-hang.s33.{201,348,361}.json`). In `c3paths2` 6 of 8 batches hung, and 6 of 10 in the centred variant. That is about 1 in 250 multinotch calls.
- **Not seen in:** star, single-notch, stepped, thin, near-collinear or splay families. All their batches finished. Every hang so far is on a plot with several notches or jogs, which is a common cadastral shape.
- **Why it is critical:** the call is synchronous and the loop is inside the library, so there is no timeout, no result and no `geometry-check-failed` warning. In the browser, the tab freezes as soon as such a plot is drawn.
- **Smallest correction (builder; may need the user):**
  1. Add the hang inputs as regression tests: `hang659.json`, `hr-hang.t1.45.json`, `hr-hang.c32.398.json`, `hr-hang.g41.190.json`, `hr-hang.s33.*.json`, and `lastinput.fh108c.json` / `lastinput.fh109c.json` (their `input` field). Wrap each in a time limit.
  2. Change the Union so it does not hit the loop. A lead, not a proof: on `hang659-union2.json`, unioning in batches of 8 rings and then unioning the partial results returned in 8 ms with 6 paths. The Positive fill rule and a further 1-unit shift still hang. A single `Clipper.Difference` against the raw rings returns in 18 ms, but as 80 paths, which looks like the cycle-1 garbage.
  3. A real guarantee needs either a different boolean engine (the plan's R5 fallback, `polygon-clipping`, which needs the user's approval under D1) or running `compute` in a Web Worker with a watchdog that ends a stuck call and returns a warned result. The watchdog is an S5-level design change.
  4. Re-run `hangrate.py` (`compute`, 3 seeds × 400) and `runpaths.py` (`setbackPolygon`, 6 m): both must finish with 0 hangs.

### C3 (critical): silent missing area: two runs that agree on the same wrong shape win over a correct run

- **Where:** `src/core/geo/setback.ts:159-160` (the first agreeing pair is returned) and `:153` (the check only rejects forbidden area, never missing area).
- **Repro, `setbackPolygon` with 6 m on every edge:** `miss103.json` (seed 203, multinotch #103, 28 vertices).
  - Runs: 883.356 (correct) / 805.138 / 1,011.332 (rejected) / 805.048.
  - The second and fourth runs agree, so 805.05 m² is returned.
  - A 10 cm grid shows 78.0 m² of allowed area missing (9%). No flag.
- **Repro, mixed setbacks:**
  - #100 (`c3paths-cases.txt`): runs 1,415.07 (correct, grid 1,415.2) / 1,408.44 / 1,408.44. The result is missing 6.2 m², a 0.2 m strip along a 27 m edge with d = 2. No zero setback is involved.
  - #733: 2.0 m² missing, same pattern.
  - #546 (`c3new-cases.a.txt`): both runs agree on 1,071.73 m². Missing 112.4 m², a 35 × 3.4 m strip along a 45.9 m edge with d = 0.
- **Through `compute`:** `centc-301-48.json` (centred multinotch, 12 m road on the longest edge, default rules). The high-rise band (0, 36] is 1,213.644 m². The grid shows 0.21 m² missing, and there is no warning. The error depends on the sub-millimetre position: none of 400 centred placements of #103 fail. So the large cases above have not yet been reproduced through `compute`, where 418 grid-checked high-rise bases came out clean.
- **Rate:**
  - 6 m on every edge: 1 in 1,229 multinotch calls at random positions, and 1 in 1,458 centred, plus 1 flagged.
  - Stepped and single-notch families: 0 in 1,600 and 0 in 2,000 calls.
  - The centred notch #98 (0.07 m²) is at the noise threshold and is not counted.
- **Smallest correction (builder):**
  1. Return the largest passing run, not the first agreeing pair. The check 4 argument shows a passing run cannot hold forbidden area when every d_i > 2 mm, so the largest passing run is never worse.
  2. Add a tightness check that rejects missing area. Every result edge must lie on a constraint: at points along each result edge, min_i(dist to edge i − d_i) ≤ `ARC_TOLERANCE_M` + slack. Points on a plot edge with d = 0 count as tight. #103's wrong runs have boundary edges 3-6 m clear of every constraint.
  3. Add fixtures: `miss103.json`, #546, #100 and `centc-301-48.json`, each checked by a grid or sampled area against an independent estimate.

### Warnings

- **W8 (latent check gaps; not reached in S3, so not critical):** `containmentViolation` (`setback.ts:118-132`) tests vertices only. `insetMultiPolygon` (`:244-254`) and the cutByLines Clipper fallback (`:355-362`, `bandViolation` at `:331-346`) never compare result edges with the subject's own edges. Injected wrong runs (`c3inject.probe.ts`) that pass the check:
  - (B) a notch bounded by zero-setback edges filled in: 15 m² outside the plot, accepted. In B3, "largest wins" picks it over a correct run.
  - (C) `insetMultiPolygon` with its hole dropped: 1,444 m² against 1,300.83 m², accepted. (C2) the hole returned as an outer ring is also accepted.
  - (D) the cutByLines fallback with its hole dropped: 1,200 against 1,100 m². (D2) a shortcut across an L's inner corner: 975 against 775 m².
  - No real Clipper output of these kinds was found. Zero setbacks occur in `compute` only when a rule is switched off, `insetMultiPolygon` is unused, and the fallback was reached 0 times.
  - Fix before S4 uses either function: check result edges against subject edges, segment to segment, as `edgeViolation` does.
- **W9 (weak tests):**
  - `setback.notch.test.ts` and its fixtures cover single notches and single or double steps only. They contain no multi-notch plot, no hang input and no missing-area input. That is why C2 and C3 pass the suite.
  - No test asserts that `compute` raises `geometry-check-failed`; there is only the `not.toContain` at `setback.notch.test.ts:149`. The wiring works: injection A4 and the real centred #171 both raise it.
- **W10 (rare flagged failures):**
  - `setbackPolygon`: 1 in 6,800 new-family calls (seed 105 multinotch #68, −0.053 m), plus centred 6 m #171.
  - Through `compute`, #171 raises `geometry-check-failed` as designed. This is acceptable behaviour; it is listed for the rate.

## Check 4: can "largest wins" return forbidden area?

**Argument.** Take `setbackPolygon` with every d_i > 2 mm, and a run R that passes the check (each result edge at least d_i − 1 mm from edge i, segment to segment; vertices within 1 mm of the plot).
- No ring of R can cross the plot boundary, since that would put it at distance 0 from an edge with d > 0. A ring lying wholly outside would come within about 1 mm of an edge. So R lies inside the plot.
- Each open capsule of radius d_i − 1 mm is connected, and R's boundary does not meet it. So the capsule is either wholly inside R or wholly outside it.
- It cannot be wholly inside, because it reaches outside the plot. So R holds no forbidden point.
- Therefore every passing run is a subset of the true buildable set. "Largest wins" is sound there, and better than the twin rule (C3).

**Injection** (crafted Clipper outputs, `c3inject.probe.ts`):
- A spurious piece inside a setback is rejected. With every run poisoned, the call is flagged (A2). When two poisoned runs agree, both are still rejected and the correct run wins (A3). `compute` raises the warning (A4).
- A piece "far from every edge" can only sit in allowed area. An overlapping duplicate there passes and inflates the area (A1: 1,316.25 against 1,296 m²); the shape is right but `areaM2` is wrong. No real output like this was seen (0 overlaps in all probes).
- A filled-in hole cannot occur in `setbackPolygon` (the true shape has no holes). It does pass for `insetMultiPolygon` and the cutByLines fallback (W8).
- Missing area always passes: that is C3.

**Real Clipper on the weaker paths (`c3real.probe.ts`).** I discarded two smoke results as probe artifacts:
- points lying exactly on s = near (fixed with a ±2 mm ambiguity band);
- self-intersecting random holes. Clipper's union of the subject alone returned 4 paths and 2 m² less; I switched to star-shaped holes.

The full run was then lost to a C2 hang.

## Check 5: determinism and performance

- **Determinism:**
  - No `Math.random`, `Date` or `performance` call in non-test `src/core` code.
  - In-process repeat: 0 of 2,080 `compute` plots differ.
  - Two processes: seed 101's batch gives the same digest twice, `d0405b5d…a5a0`, and `c2random` gives `04435642…7915` twice.
- **Performance:**
  - `compute.test.ts` `performance`, run alone three times: median 6.89, 6.90 and 6.82 ms. The assertion is `< 16` at `:188`.
  - The builder's 6.3 ms is slightly optimistic, but the criterion holds.
  - On notched plots, with up to 10 probe processes on 12 cores: median 11 ms, p90 20 ms, max 74 ms; 94 of 399 at or over 16 ms. That is not a criterion, but retries (up to 8 Clipper runs) cost time.

## Check 6: acceptance criteria and earlier warnings

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | 40 × 60, 12 m road, 5 m band, area by hand | PASS | `envelope.test.ts:46-58`; probe (a) gives 2,044.80 m²; sweep 0 / 360 |
| 2 | Concave L, 2,000 samples, both directions | PASS as written; the property **fails** on multinotch plots | `setback.test.ts:44`, `envelope.test.ts:83`, `rotation.test.ts` pass. C3 breaks the "no point outside it inside the plot is" half (#103: 78 m² of such points). |
| 3 | ข้อ 41 for 5, 8, 12, 25 m | PASS | `envelope.test.ts:10-23` |
| 4 | 2x plane ≥ h/2 | PASS | `envelope.test.ts:107-190`; 0 plane violations in 97,839 new-family bands |
| 5 | Road 8 m or frontage 10 m: high-rise empty, cites Reg 33 ข้อ 2 | PASS | `envelope.test.ts:192+`; 0 access mismatches in 2,080 plots |
| 6 | Every rule has a document and a clause | PASS | `compute.test.ts:11` |
| 7 | `compute` median < 16 ms, 20 vertices | PASS | 6.82-6.90 ms |

Earlier warnings, all still in place:
- **W2:** exact `cutByLines` with `planeLines` (`envelope.ts:257-280`); trapezoid test at `envelope.test.ts:139`.
- **W3:** `HOTEL_OPEN_SPACE` (`data.ts:33`, `:162`, `:177`).
- **W5:** "Not checked … ข้อ 2 ¶3" (`envelope.ts:204`).
- **W6:** `zz-profile.test.ts` is gone; `envelope.corner.test.ts` is present.

## Probe files (scratch)

All in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/`:
- **New probes:** `c3new.probe.ts` (families; `runseeds.py` runs it per seed with time limits), `c3paths.probe.ts` / `c3paths2` / `c3paths3` (decision paths and grid checks; `runpaths.py`, `runpaths3.py`), `c3inject.probe.ts`, `c3real.probe.ts`, `c3hrgrid.probe.ts`, `c3hangrate.probe.ts` with `hangrate.py` / `hangrate2.py`, `c3hang*.probe.ts`, `c3alt.probe.ts`, `c3repro103.probe.ts`, `c3centc.probe.ts`, `c3perf2.probe.ts`.
- **Regression inputs:**
  - hangs: `hang659.json`, `hang659-union2.json`, `hr-hang.*.json`, `lastinput.fh*.json`;
  - missing area: `miss103.json`, `c3new-cases.a.txt` (#546), `c3paths-cases.txt` (#100, #733), `centc-301-48.json`.
- **Raw output:** `c3new-*.r*.out`, `c3paths2.*.txt`, `hr-grid.*.txt`, `hangrate-*.out`, `hrgrid-*.out`, `runseeds.out`.
