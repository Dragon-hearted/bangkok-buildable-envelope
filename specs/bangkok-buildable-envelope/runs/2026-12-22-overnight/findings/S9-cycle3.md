# S9 fix slice (Photoreal toggle): independent validation, cycle 3

Validated 2026-12-23 about 01:12 to 01:21 IST, uncommitted working tree on HEAD 2ada683. Photoreal was turned on only in builds with key `test-key`, with Google answered by the fixture. No `.env*` or `.secrets/` file read; PHOTOREAL_LIVE not run; BASE_URL unset. Real Google tiles and the live site were not exercised.

## Verdict: PASS (0 critical, 2 warnings)

## Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | typecheck, unit, build, e2e, audit | pass | all exit 0; 246/246 unit (27 files); Playwright 65 passed, 1 skipped (live); `npm audit` 0 |
| 2 | regression test detects the bug | pass | temp copy with only the fix line reverted to `tileset.modelMatrix.translate(...)`: "three times" fails, lifts 31.242 / 62.484 / 93.726 m, pixels 8.95% and 18.85%. Real tree: 31.242 m each, 0.00% |
| 3 | own lift probe | pass | 5 switch-ons, a demo switch (corner), then root 403, tile 403 and garbage glb, each followed by a switch-on: every drawn tile 31.242 m, 0.00% pixels differ from the first; lift() empty when off or failed; `test-key` in no console message. tile 403 and garbage fail after the tileset has its own matrix, so the shared default is shown unchanged |
| - | root cause | confirmed | `@loaders.gl/tiles` 4.5.5 `tileset-3d.js:22` shared `new Matrix4()`, `:184` assigns it; `tile-3d.js:359` reads `tileset.modelMatrix` at each traversal, so the replacement is picked up |
| 4 | paint and legend | pass | no plot, sukhumvit and corner, designs A and B, design changed while on, demo switch while on, tile 403: photoreal colours, gradient false and matching swatches while on; after off or failure exactly colour #12b886/#7048e8, opacity .45/.35 (no design) or .22/.08, gradient null |
| 4b | standard look equals HEAD | pass | keyless HEAD build vs this tree, map clip, sukhumvit and corner: 0.000% pixels differ, both keyless and after a photoreal on/off |
| 4c | screenshots | pass | s9-envelope-busy, s9-on, s9-off opened, plus an own shot with design B over the busy city: both envelopes visible, massing readable (see W1). s6-selected-b.png not opened |
| 5 | code review | pass | hook reads only public Tileset3D/Tile3D fields (selectedTiles, transform, parent, computedTransform); no new private access; no new console call in src; no key in notice or hook; package.json and lockfile unchanged; README line matches the code (see W2) |
| 6 | keys, scope | pass | 0 files with a key pattern in src, e2e, README, DECISIONS; no `.env*` in git status; `.env.local`, `.secrets/access-key` ignored; no diff in src/core, public/data, scripts |

## Warnings

- **W1, ordinary envelope is faint with design A** (`src/map/siteLayers.ts:488`, `around: 0.3`). Design A nearly fills it, so over the busy city only a thin, muted rim of the teal envelope shows. The high-rise envelope is clear, and with design B the ordinary one is visible. Optional polish: raise `around` or leave as is.
- **W2, README wording** (`README.md:142`). "drawn on top of Google's 3D tiles" is followed by "raised structures such as the BTS viaduct sit above our flat lines". This can read as the viaduct covering the lines, which the code does not do. If parallax is meant, say for example "appear offset from our flat lines".

Note (no action needed): `lift()` returns a distance, so the test would not tell an upward lift from a downward one (`src/map/photorealLayer.ts:168`).

## State left behind

- Requested commands regenerated `dist/` (built with the local `.env.local`), `test-results/` and `e2e/screenshots/` (ignored).
- Temp folder `/tmp/s9c3.A5WeCS` remains (a hook denies recursive delete); it holds no `.env*` file.
- Nothing listens on ports 5183 to 5200.
