# S2 Site data: re-validation (cycle 2)

**Verdict: PASS** (0 critical, 0 warnings). Validated 2026-12-22. All four cycle-1 warnings are fixed. No project file changed apart from this report.

Scratch scripts: `/private/tmp/claude-501/s/595426699664/scratchpad/s2-validate2/` (`check.mjs`, `mutate.mjs`, `build_copy.py`).

## Cycle-1 warnings

- [x] **W2 stations.** Both platform polygons of BTS Asok, Nana and Phrom Phong match raw platforms tagged `network=BTS` (within 0.02 m) and lie 3.0-4.2 m from their own node. 0 shared geometries. MRT Sukhumvit is a Point equal to its node, `geometry_source: node`; the only platform within 100 m of it is BTS (99 m). The two other MRT stations are nodes.
- [x] **W1 tertiary.** `scripts/data/build.py:241` includes `tertiary`. All 5 one-way ถนนเกษมราษฎร์ segments are `measured` (18 to 19.5 m). By hand: `6ed66339` to partner `03082188`, perpendicular 11.58 m + 8.0 = 19.58, stored 19.5; `e5a2a4c2` to partner `22adad08`, 10.23 m + 8.0 = 18.23, stored 18.0. An independent recomputation of all measured widths gives 98 measured, 0 mismatches.
- [x] **W3 clean clone.** `scripts/data/download.sh:7` has `mkdir -p scripts/data/.cache` before the loop; `bash -n` and `sh -n` pass (not run). `git check-ignore -v scripts/data/.cache/x` resolves to `.gitignore:10`.
- [x] **W4 validator.** `scripts/data/validate.mjs:196-245`. Run on mutated copies of the data (README shares regenerated): zero measured roads, exit 1 (98 of 98 unmeasured; 0 Sukhumvit in 20-50 m); one measured road reverted, exit 1; MRT Sukhumvit given a BTS platform, exit 1 (shared, 125 m from node). Limit: the pairing check trusts the `oneway` property written by the build; if the property is missing altogether it still fails (`paired.length > 0`).

## Relaxed pairing rule

- Measured lines with a match on under 25% of their length: **one**. ถนนพระรามที่ 4, primary, `22062972-5630`, 133 m, 2 of 26 samples, gap 16.6 m (16.5-16.7) + 9.6 = 26 m, 320 m from the zone. Plausible for a primary road; no false pair found.
- For information, outside the suggested range: ถนนพระรามที่ 3, primary, `1fd3011e-9349` and `a0a5ecf0-65d5`, 18 m (under 20). Matched on 100% of 2.6 km (median gap 8.6 m, 6.6-15.7), so this is the mapped geometry, not a false pair. 205-218 m from the zone.

## Original criteria

- [x] `node scripts/data/validate.mjs` exit 0, all checks ok: buildings 4601, roads 1103, stations 6, zone 1, 0 invalid.
- [x] Shares match README: height 40 / num_floors 230 / default 4331; class 1005 / measured 98.
- [x] Zone: Phrom Phong BTS intersects (0 m); Soi 22 midpoint inside (56 of 63 vertices inside); (100.564, 13.742) outside; 0 of 80 Ratchadaphisek vertices (13.722-13.735 N) inside.
- [x] Sukhumvit beside the zone: 18 of 18 measured, 20-22.5 m.
- [x] Gzip total 309,529 bytes, under 10 MB.
- [x] Reproducible: a copy of `build.py` with output redirected to scratch produces all five `public/data` files byte-identical.

## Defects

None.
