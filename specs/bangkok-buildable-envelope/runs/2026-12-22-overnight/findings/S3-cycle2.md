# S3 validation, cycle 2: rule engine and envelope core (rework)

**Verdict: FAIL** (1 critical, 1 warning)

Validated 2026-12-22 against the uncommitted S3 files on top of HEAD 2ceb21b. The probes are in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/` and run with that folder's scratch vitest config. Projection, point-in-polygon, distances, areas, the ข้อ 41 conversion, the far-boundary lines and the access test are the validator's own code.

The rework fixes every cycle-1 reproduction and sweep. W2, W3, W5 and W6 are done, and so are W1 and W4. `compute` is deterministic and its median is 6.6 ms. But `setbackPolygon` still returns wrong shapes on notched plots and plots with a stepped frontage: about 0.5% of calls on those shapes. In those cases the median-of-three vote picks a wrong run, or two grid-shifted runs agree on the same wrong shape. The spurious pieces sit on the plot edge, inside the setback, up to 6 m deep and up to 65 m². A validate-and-retry wrapper, emulated in a probe, removes every failure found.

## Commands

| Command | Result |
|---|---|
| `npm run typecheck` | pass (exit 0) |
| `npx vitest run src/core` | 8 files, 73 tests pass |
| `npm test` | 8 files, 73 tests pass |
| Perf test | median 6.64 ms (min 6.29, max 7.38); still asserts `expect(median).toBeLessThan(16)` at `src/core/compute.test.ts:188` |
| `git diff HEAD -- package.json package-lock.json` | empty; `node_modules/prettier` does not exist |
| `git diff HEAD --stat` | only `DECISIONS.md` (+13). The S3 files are new and untracked. No file under `src/` outside `src/core` changed, and `plan.md` is unchanged. |

## Check 2: cycle-1 probes re-run

| Probe | Cycle 1 | Cycle 2 |
|---|---|---|
| Repro 1: `setbackPolygon`, 40 × 60 at 265°, `[3,3,3,3]` | 28.44 m² | 1,836.00 m² (hand 1,836) |
| Repro 2: `compute`, 40 × 60 at 10°, 12 m road | 1,519.28 m²; 0.565 m from an edge; max 138 m | 1,343.99 m² (hand 1,344); 6.000 m; max 131 m |
| Sweep: rectangles, 4 sizes × 360° | 134 / 1,440 wrong | 0 / 1,440 (worst −0.01 m²) |
| Sweep: `compute` 40 × 60, 360° | 38 high-rise and 20 ordinary bands wrong | 0 / 360 and 0 / 360; worst intrusion −0.000 m |
| Jitter: 300 plots at 0, 5 cm and 30 cm | 47 / 300 and 3 / 300 wrong | 0 / 300 at each level (worst 0.0 m²) |
| Random star plots through `compute` | 0 / 200 | 0 / 200 |
| `s3.probe.ts` (a), (b), (c), (d), crit 2, crit 4, access | see cycle 1 | every value identical to cycle 1 |
| Trapezoid, ข้อ 44 line distance | −0.94 m at 109 m | −0.000 m (W2 fixed); high-rise max 107 m |
| Own 20-vertex corner plot, timing | 13.12 ms | 7.12 ms |

`dbg2.probe.ts` and `dbg3.probe.ts` were not re-run. They import removed internals (`setbackPaths`, `pathsToMultiPolygon`, `subtractCapsules`, `toPath`) and only diagnosed the cycle-1 cause. `stress.probe.ts` and `p467*.probe.ts` replace them.

## New independent probe: `c2random.probe.ts`

The probe builds 600 plots, imports only `compute`, and checks them as follows:
- **Shapes:** half are random concave star shapes (6 to 16 vertices). The other half are orthogonal L, U and T shapes or plots with a stepped frontage. 40% get extra near-collinear vertices (±2 cm).
- **Placement:** random rotation and translation; half the rings are clockwise.
- **Roads:** a 4 to 30 m road on one edge, or on two consecutive edges (212 plots). In 32 plots the jog edge is marked as road.
- **Disabled rules:** access 35%, side setback 15%, high-rise setback 15%, road setback 10%.
- **Expected values, all written in the probe:**
  - the ข้อ 41 distance from the clause;
  - sides 2 m up to 9 m and 3 m above;
  - 6 m for high-rise;
  - a far line w outside each road edge's own line, with s ≥ h/2 required where s ≥ w;
  - the Reg 33 ข้อ 2 access test.
- **What is checked:** up to 10 bands per envelope, every vertex of those bands, and 200 sampled plot points per band, in both directions.

| Check | Count |
|---|---|
| Bands checked / sample points / band vertices | 6,734 / 1,346,800 / 139,127 |
| Kept points closer than allowed (> 2 mm) | 0 |
| Removed points that are allowed (> 12 mm) | 0 |
| Envelope closes before a sampled feasible point's height | 0 |
| Access verdict differs from the probe's | 0 |
| High-rise envelope not empty when access fails | 0 |
| Same input, different output (in-process repeat) | 0 / 600 |
| Band vertices inside a setback (> 2 mm) | **5, all in one plot (plot 467): see C1-residual** |

The sampling missed plot 467 because the spurious piece is only 1.96 m².

## Defects

### C1-residual (critical): `difference` still returns wrong shapes on notched and stepped plots

- **Where:** `src/core/geo/setback.ts:77-83`, `difference`: two runs, then the median of three. It is reached through `setbackPolygon` (`:150-152`), `insetMultiPolygon` (`:158-170`) and the Clipper fallback of `cutByLines` (`:253-258`).
- **Reproduction 1 (through `compute`):** ring in `plot467.json` (scratch folder), roads on edges 4 and 5, 11.5 m. Edge 1 is a 0.76 m jog between near-parallel edges 0 and 2.
  - The ordinary band (0, 9] has 2 pieces: 1,175.43 m², plus a 1.96 m² piece that lies on edge 2. Its vertices are 0 m from an edge that needs the 2 m ข้อ 50 setback.
  - The runs give 1,175.435 (correct), 1,197.820 and 1,177.397 m². The median picks 1,177.397.
- **Reproduction 2 (`setbackPolygon`, 6 m all round):** notched plot #2670 in `failing-rings-seed99.txt`.
  - It returns 1,301.58 m² in 4 pieces. A 4 cm grid estimate of the true inset is 1,236.60 m².
  - Three spurious pieces (20.86, 41.92 and 2.27 m²) have vertices on the plot edge, 6.000 m inside the Reg 33 ข้อ 4 setback.
  - The runs give 1,301.627, 1,236.535 (correct) and 1,301.580 m². Two wrong runs agree with each other, so neither the median nor a majority vote can fix this case.
- **Reproduction 3:** stepped plot #1797 gives 2,297.86 m², including a 0.22 m² piece on an edge. The grid estimate is 2,297.65 m², and the runs give 2,297.641 (correct), 2,323.409 and 2,297.856 m².
- **Two runs agree on a wrong shape:** #3278 has runs of 3,578.505 and 3,578.431 m², within the 0.1 m² test, but the result has a vertex 0.42 m inside a setback. #2166 has two identical runs and a vertex 0.028 m inside.
- **Rate, `setbackPolygon` (`stress.probe.ts`, seeds 99 and 7, 1,000 calls per shape family per seed):**
  - star plots: 0 / 2,000;
  - rectangles with near-collinear points: 0 / 2,000;
  - stepped frontage: 8 / 2,000;
  - notched: 11 / 2,000, plus 1 result with area missing;
  - worst vertex −6.000 m.
- **Rate, through `compute`:**
  - `c2random`: 1 of 600 plots.
  - `c2notch.probe.ts`, which checks every vertex of every band: 3 of 1,000 notched or stepped plots have a vertex more than 1 cm inside a setback, worst −3.0 m (plot 354, a 0.02 m² piece; the others are −0.097 and −0.013 m). One more plot is at the 2 mm tolerance.
  - The error depends on sub-millimetre coordinates: ring #2670 itself comes out right through `compute`, because re-projection moves it on the grid.
- **Why the tests miss it:** `rotation.test.ts` and `setback.test.ts` cover rectangles, the L, jittered rectangles and three star plots. None has a short edge between two near-parallel edges (a jog or a notch), which is the shape that triggers the bug. DECISIONS.md says "0 of 3,000 random plots"; that holds for star plots only.
- **Smallest correction (builder):**
  1. Validate each run before voting. Reject a run whose output has a vertex more than 1 mm inside a keep-out shape. In `setbackPolygon`, that means a vertex closer than d_i − 1 mm to edge i; inside `difference`, it means a vertex inside a clip ring.
  2. Keep trying further sub-grid shifts until a run passes. To keep the cycle-1 guard against missing area, continue until two passing runs agree within `AGREE_M2`.
  3. Evidence: `stress_retry.probe.ts` emulates this from outside. It translates the ring by sub-grid amounts and accepts the first result whose vertices pass, with up to 6 tries. Result: 0 bad of 8,000 calls on both seeds, against 19 bad without it. A retry was needed in 7 and 12 of 4,000 calls.
  4. Add regression tests: the 7 rings with their d vectors in `failing-rings-seed99.txt`, the plot 467 ring, and a notched and stepped sweep with a per-vertex distance check.

### W7 (doubtful interpretation, conservative): one infinite far line per road edge

`src/core/envelope.ts:257-259` gives each road edge its own line. On a hand-drawn frontage, short and slightly tilted edges have lines that fan out across the plot.

The perf-test plot (5 frontage edges with jogs up to 0.8 m, 12 m road) closes at 118 m. With one straight far line, parallel to the frontage chord and through its outermost point, it would close at about 124.7 m (`wobble.probe.ts`). The rule is conservative, and it is the general case of the jog limit already in DECISIONS.md. Either use one line per road group in S5 or S8 (for example parallel to the group's chord, through its outermost point), or add the tilted-edge case to the logged limit.

## Check 3: test independence and tolerances

- **`rotation.test.ts`:**
  - **Independence:** the expected values are hand values (`(w − 2d)(h − 2d)`, `36 × 56.8`, `28 × 48`, 131 m). The test has its own `distToSegment`, `insideRing`, `shoelace` and Sutherland-Hodgman `halfPlaneInset`.
  - **Half-plane reference:** it is exact for near-rectangles. With corners within about 1° of 90° and the setbacks used, segment distance and line distance differ only more than 80 m from a corner.
  - **Tolerances:**
    - 0.05 m²: the 0.1 mm grid moves a 200 m outline by at most 0.01 m², and the L's single quarter arc (about 3.1 m long, 1 cm overshoot) adds at most 0.031 m².
    - 2 mm on kept points and 12 mm on removed points: the grid, plus the 1 cm arc tolerance.
  - **Strength:** it would have caught cycle-1 C1, which was off by 2 to 2,035 m² on the same shapes. It does not cover the residual (no notch or jog).
- **Trapezoid test (`src/core/envelope.test.ts:138-190`):**
  - **Expected value:** the test's own Sutherland-Hodgman 6 m inset, cut at y = h/2 − 20. The inset is exact, because the plot is convex and the setback is a uniform 6 m. Every plot point has s ≥ w, so the cut applies everywhere.
  - **Tolerance:** 0.05 m². Grid rounding gives about 0.01 m². The arcs do not touch the inset: its corners are 7.4 m and 10.3 m from the plot vertices, beyond the 6.01 m arcs.
  - **Maximum height:** 147 m is derived by hand. The deepest point is at y = 54, and 54 + 20 = 74 m, so the 148 m band is degenerate.
  - **Strength:** under the old capsule code the band areas would differ (the cycle-1 probe was 0.94 m too close at 109 m), so the test guards W2.
- **`envelope.corner.test.ts`:** 6 m all round puts the deepest point at y = 54. 2 × (54 + 30) = 168 m, so the last band tops at 167 m. The value is derived by hand.

## Check 4: W2 against the clause text

- **ข้อ 44** (`reg55-2543.txt:320-321`): "ความสูงของอาคารไมวาจากจุดหนึ่งจุดใด ตองไมเกินสองเทาของระยะราบ วัดจากจุดนั้นไปตั้งฉากกับแนวเขตดานตรงขามของถนนสาธารณะที่อยูใกลอาคารนั้นที่สุด" (height at any point is at most twice the horizontal distance measured from that point perpendicular to the opposite boundary line of the nearest public road). Measuring to the whole line matches "ตั้งฉากกับแนวเขต". Every road keeps its plane, which is stricter than "the nearest road". That is unchanged from cycle 1 and conservative.
- **The s ≥ near restriction:** only points on the plot side of the edge's own line are measured. The clause does not say this. Points beyond that line exist only on concave plots or at jogs, where a straight road along the line cannot run. The reading is reasonable, and it is documented at `src/core/envelope.ts:251-256` and in DECISIONS.md (03:30). In `c2random`, 4% of band samples (53,722, mostly on star plots) were exempt this way.
- **ข้อ 46** (`:333-335`): "... ตั้งฉากกับแนวเขตถนนสาธารณะดานตรงขามของสายที่กวางกวา และความยาวของอาคารตามแนวถนนสาธารณะที่แคบกวาตองไมเกิน 60 เมตร" (measured perpendicular to the opposite boundary of the wider road, and the building's length along the narrower road must not exceed 60 m). The logic at `src/core/envelope.ts:149-162` is unchanged.
- **Probe (c) gives the same results as cycle 1:**
  - 40 × 60: the soi has `ownPlane=false`; the plane comes from the 20 m road only; 147 m.
  - 40 × 70: both planes apply, with `corner-over-60m`; 83 m.
  - 60 × 40: the plane comes from the 20 m road only; 147 m.
  - In all three, the minimum of the distance to the wide road's far line minus h/2 is −0.0000.
  - The corner test still gives 167 m.

## Check 5: W1, W3, W4, W5, W6 and the acceptance criteria

- **W3:** resolved. `src/core/rules/data.ts:32-36` (`HOTEL_OPEN_SPACE`), `:162` and `:177`. `src/core/compute.ts:113` and `:121` append it to the hotel reason. The value stays 30. Tested at `src/core/compute.test.ts:78-90`.
- **W5:** resolved. `src/core/envelope.ts:203-206`: "Not checked: ... ข้อ 2 ¶3 ...". Tested at `src/core/compute.test.ts:92-97`.
- **W6:** resolved. `zz-profile.test.ts` is gone, and `src/core/envelope.corner.test.ts` has a hand-derived header. The test was renamed rather than moved into the ข้อ 46 block; that is acceptable.
- **W1:** resolved by `rotation.test.ts`, which uses rotated, non-integer and jittered plots and its own geometry.
- **W4:** resolved. The median is now 6.64 ms, about 2.4 times below the limit.

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | 40 × 60, 12 m road, 5 m band, area by hand | PASS | `envelope.test.ts:46-58`; probe (a) gives 2,044.80 m²; the 360° sweep gives 0 / 360 wrong |
| 2 | Concave L, 2,000 samples, both directions | PASS as written | `setback.test.ts:44-69` and `envelope.test.ts:83-104`; `rotation.test.ts:97-119` at every 5°. The general property fails on some notched or stepped plots (C1-residual). |
| 3 | ข้อ 41 for 5, 8, 12, 25 m | PASS | `envelope.test.ts:16-23`, hand values |
| 4 | 2x plane ≥ h/2 from the far boundary | PASS | `envelope.test.ts:107-190`, `rotation.test.ts:159-167`; `c2random` found 0 plane violations |
| 5 | Road 8 m or frontage 10 m: high-rise empty, reason cites Reg 33 ข้อ 2 | PASS | `envelope.test.ts:199-212`; the access boundary cases match cycle 1 |
| 6 | Every rule has a document and a clause | PASS | `compute.test.ts:11-20`, for all 3 types |
| 7 | `compute` median < 16 ms, 20 vertices | PASS | 6.64 ms; the assertion is at `compute.test.ts:188` |

## Check 6: determinism

- No `Math.random`, `Date` or `performance` call in non-test `src/core` code. Ties in the median sort keep their order because the sort is stable.
- `c2random` computes each plot twice in the same process: 0 / 600 differ.
- Two separate processes give the same SHA-256 over all 600 envelopes, `d4b0e2c406a43ae8922bbbb63a442064f6a4ca1b8207d08b45386847817c532b`. The set includes plot 467, which takes the third-run path.
- `c2670.probe.ts`: three repeat runs give identical output.

## Notes (not counted)

- `envelope.test.ts:98-101` and `setback.test.ts:57,188` still classify points with the module's own `pointInMultiPolygon`. This is not blocking, because `rotation.test.ts` covers the same property with its own code.
- The Clipper fallback of `cutByLines` (for polygons with holes) and `insetMultiPolygon` (S4 will likely use it) go through the same `difference`. The C1-residual fix should live in `difference` or cover both callers.
- The cycle-1 notes still apply: the ordinary envelope tops at exactly 23 m, and ข้อ 50 is not applied to road edges.

## Probe files (scratch)

All in `/private/tmp/claude-501/s/595426699664/scratchpad/s3-validate/`:
- cycle-1 probes, re-run: `sweep.probe.ts`, `jitter.probe.ts`, `repro.probe.ts`, `s3.probe.ts`, `rand.probe.ts`;
- the new independent probe: `c2random.probe.ts`;
- failure analysis: `c2debug.probe.ts`, `c2dump.probe.ts`, `p467.probe.ts`, `p467b.probe.ts`, `stress.probe.ts`, `stress2.probe.ts`, `grid.probe.ts`, `c2notch.probe.ts`, `c2670.probe.ts`;
- the emulated fix: `stress_retry.probe.ts`;
- W7: `wobble.probe.ts`;
- regression inputs: `plot467.json`, `failing-rings-seed99.txt`, `cases.txt`;
- raw output: `out-cycle2.txt`, `stress2.out`.
