# S3 validation, cycle 4: rule engine and envelope core (clipper2-ts 3.0.1)

**Verdict: PASS** (0 critical, 1 warning).

Validated 2026-12-22, 13:33 to 14:18, against the uncommitted S3 and S4 files on top of HEAD cca8d1d. The S5 files (`src/map`, `src/ui`, `src/state`, `src/App.tsx`, `e2e/`) were ignored. All probes are in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/`; the new ones start with `c4`, and their raw output is in its `c4/` folder. Geometry, point-in-polygon, distances, areas, grids and the ข้อ 41 values are the validator's own code. Only `compute`, `setbackPolygon`, `insetMultiPolygon` and `cutByLines` come from the project.

Both cycle-3 criticals are closed:
- **C2 (hang):** none seen in any run. clipper2-ts returns in milliseconds on every input clipper2-js hung on, including the raw 64-path union.
- **C3 (silent missing area):** none seen on real engine output. The miss103, #546, #100, #733 and centc-301-48 inputs are now exact to the arc tolerance, and 14,400 grid-checked calls are clean.
- **W8 and W9:** closed.

One latent check gap remains (W11). A result with an exact duplicate piece, or with a whole piece missing, passes every check without a warning. It shows up only under injected engine faults: no real output did this.

## How the cycle-3 probes were run on the new engine

The cycle-3 probes count runs by wrapping clipper2-js `Clipper.Difference`, which the project no longer calls. So:
- `c4.config.mjs` aliases `clipper2-js` to `c4shim.ts`.
- `c4setup.ts` wraps clipper2-ts `booleanOpWithPolyTree`. After each real run, it hands the flattened output to the shim's hook, so the old counters and the injection probe work unchanged. When a hook returns crafted rings, the tree is rebuilt from them as given (no clean-up).
- The config selects one file through `PROBE`. A name filter is not safe here: `s3.probe.ts` also matches `c3paths3.probe.ts`. That made the first `s3` run look like a hang; it was the other file's long grid run, not the product.

## Check 1: commands (Node v22.23.3)

| Command (each under `perl alarm 600`) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npx vitest run src/core` | 14 files, 143 tests pass, 3.6 s |
| `npm test` | 20 files, 183 tests pass, 3.8 s (the builder's count is right) |

## Check 2: engine imports

- `rg -n "from 'clipper2-js'" src` finds nothing.
- The only engine import is `src/core/geo/setback.ts:3-12` (`clipper2-ts`); the only other mention is the `vi.mock` in `setback.engine.test.ts:15`.
- `clipper2-ts` is pinned to `3.0.1` (licence BSL-1.0).
- **Note:** `clipper2-js` is still listed in `package.json` dependencies, and it is in the lock file. No code imports it.

## Check 3: cycle-3 probes and every regression input

**Replays** (`c4replay.probe.ts`, 5 cm grid against the true set):

| Input | Runs | Time | Result |
|---|---|---|---|
| `hang659`, `hr-hang.s33.{201,348,361}`, `lastinput.fh{102,103,104,108,110}s`, `lastinput.prog2` (`setbackPolygon`) | 1 each | 1.4-11.3 ms | not flagged; 0.000 m² missing, 0.000 extra, 0 overlap; worst outline margin −0.0001 m |
| `miss103` (cycle 3: 805.05 m², 78 m² short) | 1 | 1.0 ms | 883.367 m² (grid 883.42); 0.000 missing |
| `#546` (112 m² short) / `#100` / `#733` | 1 each | 1.2-2.0 ms | 1,184.746 / 1,415.090 / 1,178.978 m²; 0.000 missing, 0.000 extra |
| `compute`: `hr-hang.t1.45`, `c32.398`, `g41.190`, `lastinput.fh108c`, `fh109c` | 4 each | 6.0-18.6 ms | no warning; high-rise base 0.000 missing, 0.000 extra against the 6 m inset |
| `compute`: `centc-301-48` (0.21 m² short) / `302-171` / `308-98` | 5 each | 2.1-19.1 ms | no warning; 0.000 missing, 0.000 extra |
| Library: `hang659-union1/2.json` (64 paths), clipper2-ts `union` | — | 2-7 ms | 2 paths |

`plot467` (rules `reg33-setback` and `reg55-road-setback` off) is not a 6 m inset, so it was not compared against one. The `p467` probe below covers it.

**Probe reruns:**

| Probe | Cycle 3 | Cycle 4 |
|---|---|---|
| `c3new`, seeds 101-110 (7 of 20 batches hung) | hangs | 20 of 20 batches finish in 2-4 s. 12,000 `setbackPolygon` calls and 2,400 `compute` plots (109,753 bands): 0 bad shapes, 0 sampled missing area, 0 flagged, 0 outside, 0 overlapping pieces, 0 band gaps, 0 access mismatches, 0 nondeterministic; max 1 engine run per call |
| `c3hangrate` (`compute`, default rules, multinotch): seeds 31, 32, 41, 42 + fresh 51, 52, 400 each | about 1 in 310 hung | 2,400 calls, 0 hangs. Median 8 ms, max 142 ms with about 12 probe processes running |
| `c3hangrate` `sb6` (6 m everywhere): seed 33 + fresh 53 | 3 / 400 hung | 800 calls, 0 hangs; median 1 ms, max 24 ms |
| `c3hrgrid` (high-rise base against a 10 cm grid of the 6 m inset): seeds 41, 42 + fresh 43 | 418 clean, but hung | 639 bases checked: 0 missing or extra > 0.05 m², 0 warnings |
| `c3paths`, `c3paths2`, `c3paths3`, as `c4paths` (10 cm grid on every call, not only retried ones) | twin-rule misses | 14,400 calls: 6 m and mixed setbacks, random and centred placement, multinotch / stepped / notch, seeds 501-506 plus the cycle-3 seeds 203 (miss103's batch) and 424242 (#100, #733). 0 calls missing > 0.05 m²; worst missing 0.000 m², worst extra 0.010 m² (one cell); every call 1 run |
| `c3inject` (crafted outputs) | B, C, C2, D, D2 accepted | see check 4 |
| `stress`, seeds 99 and 7, 4,000 each | 0 bad | 0 bad, 0 missing; no call needed a third run |
| `c2notch`, 4,000 plots | 0 bad | 0 bad: 302,276 bands, 4,990,327 vertices; worst margin 0.000 m |
| `c2random`, 600 plots, 1,368,400 samples | 0 on every count | 0 wrong-in, 0 wrong-out, 0 bad vertices, 0 access mismatches. 1 "closes early" (plot 544), which is a probe artifact (see below). Digest `5aeac75d…43e0` in both processes |
| `p467`, `p467b` | 1,175.435 m² | 1,175.440 m², 1 piece, 1 run |
| `grid` #1797 / #2166 / #2670 | right | 2,297.65 / 1,489.55 / 1,236.55 m², against grid estimates 2,297.65 / 1,489.58 / 1,236.60 |
| `c2670` | 3 identical runs | 3 identical: 1,236.55 m², max 106 m |
| `sweep`, `jitter`, `repro` | 0 wrong | 0 / 1,440, 0 / 360, 0 / 300 at every jitter level; repro values as before |
| `s3` (a)-(d), criteria 2 and 4, ข้อ 44 trapezoid, access | pass | 26 / 26 pass; values as in cycle 3 |
| `c3real` (real engine on zero-setback sides, the cutByLines fallback with holes, and `insetMultiPolygon` with holes), seeds 5150 and 4242 | lost to a hang | 6,000 zero-side calls, 3,417 fallback calls, 3,417 inset calls: 0 bad, 0 flagged. 5 "fallback.missing" are probe artifacts (see below) |

**Two probe artifacts, not defects:**
- **c2random plot 544:** the high-rise stops at 90 m. The probe expected 91 m because the base's farthest vertex is s = 45.594 m from the far boundary. But the (90, 91] band would hold only 0.0075 m² (my own half-plane clip), which is under `MIN_PIECE_M2` (0.01 m²). Dropping it is by design (`setback.ts:493`). (`c4p544*.probe.ts`)
- **c3real's 5 fallback cases:** each is one sample in the 2 mm strip just past s = near, which the probe treats as allowed even though cutByLines removes it. A 2 cm grid with the strips excluded shows at most 0.001 m² missing or extra (`c4fbmiss.probe.ts`).

## Check 4: new probes

### (a) The cycle-3 families with fresh seeds

`c3new` (multinotch, thin, near-collinear, splay) on 30 fresh seeds, 301-330:
- 36,000 `setbackPolygon` calls: 0 bad shapes, 0 sampled missing area, 0 flagged, 0 outside, 0 overlapping pieces; worst margin −0.0002 m; max 1 run.
- 7,200 `compute` plots (328,351 bands): 0 on every count.

With the old seeds, that makes 48,000 calls and 9,600 plots.

`insetMultiPolygon` is now on the live path: S4's `fitOpenSpace` (`designs.ts:218`) calls it about 1.3 times per `compute`. 240 `compute` plots made 2,188 engine runs: 1,872 from `setbackPolygon` and 316 from `insetMultiPolygon`; the cutByLines Clipper fallback ran 0 times. `c4inset.probe.ts` checked it directly:
- 262 calls on real envelope plates (70 with several pieces), d = 3 mm to 3.5 m;
- each compared on a 5 cm grid with {p in plate : distance to every plate edge ≥ d};
- worst missing, extra and overlap all 0.000 m²; 0 flagged, 0 retried.

### (b) Trying to break the new checks

`c4break.probe.ts` crafts engine outputs through the mock; each result is compared on a 2 cm grid.

| Crafted run (every run) | Result |
|---|---|
| Exact duplicate of the whole correct piece (40 × 40, d = 2) | **accepted, no flag**: 2 pieces, 2,592 m² (true 1,296), 1,296 m² overlapping |
| Dumbbell (two 20 × 20 squares, 3 m neck, d = 2): one of the two pieces dropped | **accepted, no flag**: 256.6 m² (true 513.2), 255.4 m² missing |
| Dumbbell: one piece duplicated | **accepted, no flag**: 769.8 m², 256.6 m² overlapping |
| `compute` 40 × 60 with every run duplicated | **no warning**; ordinary band 0 is 4,089.6 m² (true 2,044.8), high-rise band 0 is 2,688 m² (true 1,344); design A GFA comes out 0 (clean run: 9,226) |
| `compute` on the dumbbell with a piece dropped | no warning; the envelope comes out wrong |
| `insetMultiPolygon`, two squares by 1 m: one piece dropped / every piece duplicated | **accepted, no flag**: 324 / 1,296 m² (true 648) |
| L plot, d = 6: the reflex-corner arc pushed out by 5, 10.5, 12, 20, 50, 200 mm | flagged every time. The disc overshoot already uses 10 of the 11 mm `TIGHT_M`; missing area was 0.000-1.787 m² |
| L plot: the arc replaced by a chamfer | flagged |
| 40 × 40, d = 2: convex corner chamfered by 3, 6, 10, 15, 20, 30, 50 cm | flagged every time (from 3 cm) |
| 20° wedge: tip cut 0.3, 0.6, 1.0 m back | flagged |
| c3inject B (notch filled across zero-setback edges), C and C2 (inset hole dropped, or returned as an outer ring), D and D2 (fallback hole dropped, or a shortcut across the L's inner corner) | **flagged now** (cycle 3: accepted). W8 is closed |
| c3inject A1 (overlap of a different size in every run, boundary far from every constraint) | flagged by the gap check; the returned area is 1,316.25 against 1,296 |
| c3inject A2, A3, A4, B2, B3 | A2 flagged; A3, B2 and B3 return the correct shape; A4 raises `geometry-check-failed` |

**Why the gap check cannot catch these two, and catches the rest.** Take a run that passes excess and gap. Every stretch of its boundary is within 11 mm of the true boundary, and none of it holds forbidden area. So, up to a strip about 11 mm wide, the run is a union of whole pieces of the true set. Nothing checks that every piece is there exactly once.

So no silent wrong shape or silent missing area survived on real output. Under injected faults, two kinds do (W11). A flagged result can still be wrong (for example B returns 1,008 m², which holds 15 m² outside the plot), but it always comes with `geometry-check-failed`; that is the design.

## Check 5: determinism and performance

**Determinism:**
- Two processes give the same digest: c2random `5aeac75d…43e0` twice, and c3new seed 101 `compute` `556d83a0…1f27` twice.
- Repeating each c3new `compute` in the same process gives 0 differences in 9,600 plots.
- No `Math.random`, `Date` or `performance` call in non-test `src/core` code.

**Performance:**
- `compute.test.ts` `performance` (assertion `< 16` at `:193`), run alone three times: median 4.37, 4.34 and 4.47 ms. The criterion holds, and the builder's 4.3 ms is right.

`c4perf.probe.ts`, quiet machine, two runs; `buildDesigns` is wrapped to measure the S4 share:

| Plot | `compute` | S4 designs |
|---|---|---|
| The project's 20-vertex perf plot | median 4.43 / 4.57 ms, max 5.8 / 7.5 ms | 2.7 ms (60%) |
| My own 20-vertex corner plot | median 9.06 / 9.01 ms | 6.7 ms (74%) |
| 381 notched multinotch plots (20-48 vertices, median 34) | p50 7.02 / 6.94 ms, p90 11.8, p99 20.5 / 20.7, max 26.9 / 27.0 ms; 18 (4.7%) at or over 16 ms | p50 3.7 ms (60%) |

On the notched plots the engine runs 4 times per `compute` at p50 (max 6), and never retries. The envelope part alone is about 3.3 ms at p50.

These notched figures are above the builder's (p50 4.7, p99 13.2, max 17.2 ms). My plots have more vertices, and the criterion covers only the 20-vertex median. The tail on large notched plots comes mostly from S4.

## Check 6: acceptance criteria and earlier warnings

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | 40 × 60, 12 m road, 5 m band, area by hand | PASS | `envelope.test.ts:46`; probe (a) 2,044.80 m²; `sweep` 0 / 360 |
| 2 | Concave L, 2,000 samples, both directions | PASS | `setback.test.ts:46`, `envelope.test.ts:83`; the property now also holds on multinotch plots (14,400 grid-checked calls, 0 missing) |
| 3 | ข้อ 41 for 5, 8, 12, 25 m | PASS | `envelope.test.ts:10-23`: 3.5, 2, 1.2, 2 m, matching my own reading |
| 4 | 2x plane ≥ h/2 | PASS | `envelope.test.ts:107-190`; 0 plane violations in about 438,000 c3new bands; crit4 min margin −0.0000 |
| 5 | Road 8 m or frontage 10 m: high-rise empty, cites Reg 33 ข้อ 2 | PASS | `envelope.test.ts:199`, `:207`; 0 access mismatches in 9,600 plots |
| 6 | Every rule has a document and a clause | PASS | `compute.test.ts:11` |
| 7 | `compute` median < 16 ms on a 20-vertex plot | PASS | 4.34-4.57 ms, designs included |

**Earlier warnings:**
- **W2** holds: exact `cutByLines` with `planeLines` (`envelope.ts:257-280`), trapezoid test `envelope.test.ts:173`.
- **W3** holds: `HOTEL_OPEN_SPACE` (`data.ts:33`, `:162`, `:177`).
- **W5** holds: "Not checked … ข้อ 2 ¶3" (`envelope.ts:204`).
- **W6** holds: `envelope.corner.test.ts` is present, `zz-profile.test.ts` is gone.
- **W8** closed: `outsideM`, `setback.ts:222-257`; see check 4.
- **W9** closed:
  - `setback.regress.test.ts` holds the hang and short fixtures, the 6 `compute` sites and a multinotch family (seeds 3 and 17, 150 plots each, checked against an exact scanline area);
  - `setback.engine.test.ts:132` asserts that `compute` raises `geometry-check-failed`.
- **W10** closed: 0 flagged results in every real run above.

## Check 7: the worker-based test

I read `setback.regress.test.ts:28-89`. I then ran a verbatim copy of its `BOOT` and `inWorker` (`c4worker.probe.ts`) against stand-in modules:

| Stand-in | Outcome |
|---|---|
| A synchronous infinite loop | rejected after 20,003 ms: "setbackPolygon: 1 calls gave no result within 20000 ms (hang?)" |
| A module that throws on load | rejected after 38 ms |
| A worker that calls `process.exit` | rejected after 20,002 ms with the same "hang?" message |

The vitest run exits normally (41 s for the three tests, exit 0). The time limit is a `setTimeout` on the main thread, which stays free while the worker spins, and `worker.terminate()` stops a busy thread. `TEST_MS` (60 s) is above `LIMIT_MS` (20 s). So an engine hang fails the test cleanly and cannot hang the suite.

**Notes, not defects:**
- There is no `exit` handler, so a worker that dies without posting is reported as a hang after 20 s.
- One worker runs a whole batch, so a hang names the batch, not the input.
- The worker needs Node ≥ 22.18 (type stripping, `module.registerHooks`). Nothing pins that: there is no `engines` field, no `.nvmrc` and no CI. On an older Node the test fails cleanly, but does not run.

## Defects

### W11 (warning, latent check gap): a duplicate piece or a missing whole piece passes `difference` silently

- **Where:** `src/core/geo/setback.ts:266-287` (`difference`). None of the three checks looks at whether pieces overlap or whether a piece is absent:
  - `outsideM` (`:222-257`);
  - the caller's `excess` (`edgeExcess`, `:137-154`);
  - `gap` (`gapFrom`, `:171-189`).
- **Effect:**
  - An exact duplicate doubles `areaM2` in `compute`, with no warning.
  - A dropped piece removes it from the envelope, with no warning.
  - Both reach `insetMultiPolygon`, so S4's floor plates are exposed too.
- **Repro:** `c4break.probe.ts` cases 1, 2, 2b, 5, 5b, 6, 6b.
- **Why a warning, not critical:**
  - Only crafted engine output triggers it.
  - Real clipper2-ts output showed 0 overlapping pieces and 0 missing pieces in 14,400 grid-checked calls, 639 high-rise bases, 262 real-plate insets, 48,000 sampled `setbackPolygon` calls and 9,600 `compute` plots.
  - The builder already notes that duplicates are not checked.
- **Smallest correction (builder):** add two cheap guards to the run check in `difference`, so a run that fails either one is retried and, if every run fails, flagged:
  1. **No overlap:** one interior point of each result piece must lie in no other piece. A polytree never returns overlapping pieces, so this costs nothing on correct runs.
  2. **No missing piece:** points on a coarse grid (about 0.5 m) that are at least `TIGHT_M` + 0.5 m clear of every constraint, and inside the subject, must lie in the result. This catches any missing piece larger than about 1 m².

  Then add the dumbbell and duplicate cases to `setback.engine.test.ts`.

### Notes (not counted)

- `clipper2-js` can be dropped from `package.json` dependencies.
- On notched 20-48-vertex plots, 4.7% of `compute` calls take 16 ms or more (max 27 ms), and 60% of that time is S4 designs. This is not an S3 criterion; it is worth watching for S4 and S5 interactivity.

## Probe files (scratch)

All in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/`:
- **Harness:** `c4.config.mjs`, `c4shim.ts`, `c4setup.ts`, `c4lib.ts`, `c4run.sh`, `c4runseeds.py`, `c4agg.py`.
- **New probes:** `c4replay`, `c4union`, `c4break`, `c4inset`, `c4paths`, `c4real`, `c4fbmiss`, `c4p544`, `c4p544b`, `c4perf`, `c4worker` (each `.probe.ts`); stand-in modules in `c4w/`.
- **Output:** `c4/*.out`, `c4/*.txt`, `c4/*.jsonl`, `c3new-{sb,c}.c4r*.out`, `hr-grid.c4g*.txt`, `hr-prog.c4*.txt`, `c2random.hash.c4{a,b}.txt`.
