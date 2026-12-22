# S9 (Photoreal toggle): independent validation, cycle 2

Validated 2026-12-22 about 23:38 to 23:55 IST, working tree on HEAD a13021d. Photoreal was turned on only in builds with key `test-key` (googleapis routed to a fixture and DNS-blackholed). No `.env*` or `.secrets/` file read; PHOTOREAL_LIVE not run; BASE_URL unset. Real Google tiles were therefore not exercised.

## Verdict: PASS (0 critical, 3 warnings)

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | typecheck, unit, build, e2e, audit | pass | 246/246 unit (27 files); build exit 0; Playwright 63 passed, 1 skipped; `npm audit` 0 |
| W1 | tileset check | pass | Google-like (root box, nested `.json` x2 levels, two empty nested tilesets, glbs): status on, all 7 files requested. Region-only and sphere-only: on. Empty root, null child, child without volume, version 2.0, bad nested tileset (2 kinds), string region: "the tiles could not be read", layers identical, 1 canvas, no page error. Null content / out-of-range region pass the check and end by timeout, no error |
| W2 | load timeout | pass | No fire after success (8 s limit, waited past it); off before expiry stays off; old timer does not fail a re-toggled load; default limit on a hung root: failed at 20.1 s, correct notice, restored, retry reaches on |
| W3 | attribution | pass with N1 | 483-char line: 1280x720 4 lines, 1440x900 3 lines, 800x720 9 lines; never clipped, nothing on top of the text (hit test), legend and MapLibre attribution above it; `--google-line` follows resize and is removed on off |
| W4 | plain "Google Maps" | pass | Screenshot: same font, size and colour as the credits |
| W5 | corrupt-glb tests | pass | Truncated and garbage glb cases present and passing with console key assertion; see N3 |
| 3 | regressions | pass | 0/40/300 ms fast toggling, off while loading, demos while on (0 base layers visible), draw and drag while on (numbers identical on/off), root 403/429, tile 403/429/500, root/tile network abort, delayed 403 after off, one tile ok one 500, non-JSON root, empty glb. No page error, no `key=`/`test-key` in any console message |
| - | default view | pass | Keyed build, draw + 3 demos + zoom: 0 googleapis requests, photorealLayer chunk not loaded |
| 4 | keys, scope | pass | 0 key-pattern files in src, e2e, README, DECISIONS; no `.env*` in git status; `.env.local` ignored; `git diff HEAD` on src/core, public/data, scripts empty (scripts/data/explore*.py untracked, unrelated) |
| - | bundle | pass | keyless index js gzip -9: HEAD 418,923 B, S9 421,560 B (+2,637 B); css +198 B |
| 5 | screenshots | pass | s9-on, s9-off, s9-failed, s9-unconfigured, s9-attribution-800 opened; each matches its name. s6-selected-b.png not opened |

## Warnings

- **N1, wrapped attribution covers the base map tile notice** (`src/index.css:933` `bottom: 30px` vs `.google-attribution` at :1004). With a base map tile notice showing and photoreal on with a multi-line attribution, the line lies over the notice and its Dismiss button cannot be clicked (hit test false at 800, 1024 and 1280 px). Not seen as a problem with a one-line attribution (notice bottom 690, line top 696). Smallest fix: `.map-notice.bottom { bottom: calc(var(--google-line, 0px) + 30px); }` (and the same offset for `.raised`, :1047).
- **N2, bottom notices are unreadable at 800 px** (`src/index.css:936` `max-width: min(460px, calc(100% - 384px - 358px))` = 58 px). The photoreal failure and timeout notice becomes a one-letter-wide column, 1055 px tall, starting above the viewport (top -427). Dismiss stays clickable. The rule predates S9 (S8), but S9's new notice uses it. Fine at 1024 (282 px) and 1280 (460 px). Smallest fix: give max-width a floor, e.g. `max(240px, ...)`.
- **N3, committed test gaps** (`e2e/photoreal.spec.ts`). The fixture has no nested `.json` tileset, so the nested path of the stricter check has only unit tests; the timeout test does not assert that the console is free of the key; no test that the timer stays quiet after success or re-toggle. All three behaviours pass in my probes.

Note: the 20 s limit is from switch-on; on a very slow connection a real load could exceed it. Not testable without Google.
