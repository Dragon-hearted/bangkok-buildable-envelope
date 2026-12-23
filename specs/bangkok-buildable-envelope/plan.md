# Plan: Bangkok buildable envelope tool (zone ย.10-7)

> A browser tool: draw a plot in Asok / Phrom Phong, mark the road it faces, pick condo, hotel or office, and see the rules that apply, the 3D space the building may fill, and two concept designs with pass/fail checklists, among the real buildings around it.

**Progress:** 15/15 slices complete · **Status:** all 15 slices complete; C5 code freeze 23 Dec 18:00 IST; C6 submission review · **Part:** single

> **Status markers:** [] idle · [wip] in progress · [x] complete · [f] failed.
> All tasks start [] ; the build workflow updates them as it works.

> **Build this plan:** `/build-plan specs/bangkok-buildable-envelope/plan.md`. The orchestrator dispatches
> builders and validators per slice in dependency order. After edits, refresh `plan.html` from `templates/plan.html`.

## TL;DR (read this first)

A static Vite + React + TypeScript site. All rules and geometry run in the browser, so every change updates in one frame with no server. A pure TypeScript core turns the plot, the roads, the building type and the rule data (2013 Bangkok plan art. 17, Reg 55, Reg 33, each value with its clause) into a stepped 3D envelope and two designs (A low-rise under 23 m, B high-rise). MapLibre draws it over OpenFreeMap tiles, among the real buildings from a static Overture/OSM extract. Agents build the core and the data overnight in parallel. The candidate reviews in the morning, approves each outward step (repo, deploy), and writes the submission doc.

## Clock

- Deadline: 2026-12-24 01:44 IST (2026-12-23T20:14:58Z). Submit target: 2026-12-23 23:44 IST.
- Overnight build: 22 Dec 03:30-09:30 IST, local commits only. Morning review checkpoint 09:30 IST.
- End-to-end v1 deployed: target 22 Dec 20:00 IST. Photoreal gate: 23 Dec 12:00 IST. Code freeze: 23 Dec 18:00 IST.
- Call `time_left` at each checkpoint and log the hours left.

## What you get when this ships

- G1. Any plot shape, drawn and edited on the map, with area in m² and rai-ngan-wah.
- G2. The rules that apply, each with its value, Thai name, and the source clause, for condo, hotel or office.
- G3. A stepped 3D envelope that follows the plot outline. Each rule can be switched off in preview to show what it changes.
- G4. Two designs per type with editable floors, a floor-area table that sums to the GFA, and a pass/fail checklist.
- G5. The plot among the real buildings, roads and BTS/MRT stations of Asok / Phrom Phong.
- G6. Live at a public Cloudflare Pages URL, with a public GitHub repo and README.

## Non-goals (out of scope)

- N1. Other zones or the 4th-revision plan.
- N2. A backend, accounts, saving projects, or exports.
- N3. Real architectural plans: unit layouts, cores, structure, parking layouts. Designs are massing only.
- N4. Airport and Rattanakosin height limits, EIA approval logic, and land-title data. The tool shows these as notes, not checks.
- N5. Mobile layout. A laptop browser is the target.
- N6. Writing any part of the submission doc, or notes for it. The candidate writes it (brief section 6).
- N7. Bonus FAR inputs (arts. 51-57). The rules panel lists the +20% bonus as info, and max FAR stays 8.

## The slices (how the work is cut)

| # | Slice | What it delivers (end-to-end) | Blocked by | Agents | Status |
|---|-------|-------------------------------|------------|--------|--------|
| S0 | Scaffold | Vite + React + TS app that builds, with test runners and the core geo helpers | None | builder, validator | [x] |
| S1 | Map and plot drawing | 3D map of Asok / Phrom Phong; draw and edit a plot of any shape; live area | S0 | builder, validator | [x] |
| S2 | Site data | Static GeoJSON: buildings with heights, roads with widths, stations, the ย.10-7 boundary, with provenance | None | builder, validator | [x] |
| S3 | Rule engine and envelope core | Pure TS: rule data with clauses, per-edge setbacks, height bands, the 2x road plane, the envelope | S0 | builder (deep), validator | [x] |
| S4 | Design and checklist core | Pure TS: designs A and B per type, floor table, checklist | S3 | builder (deep), validator | [x] |
| S5 | Live envelope on the map | Road edges, type, rules panel with per-rule preview, envelope in 3D, zone and station checks, all live | S1, S2, S3 | builder (deep), validator | [x] |
| S6 | Designs on the map | Design cards with floor steppers, checklists, massing in 3D | S4, S5 | builder, validator | [x] |
| S7 | Deploy v1 (gated) | Public GitHub repo and Cloudflare Pages URL, after candidate approval | S6 | builder, validator | [x] |
| S8 | Hardening and client polish | Bad-input handling, demo plots, legend, performance, "try to break it" tests | S6 | builder (deep), validator | [x] |
| S9 | Photoreal toggle (stretch, gated) | Google Photorealistic 3D Tiles toggle, only if S7 is done by 23 Dec 12:00 IST and the candidate approves the key | S7 | builder, validator | [x] |
| S10 | Repo README | Setup, method, data and rule sources, known limits | S7, S8 | builder, validator | [x] |
| S11 | Drawing recovery | Crossing refused per click while drawing, undo corner, Finish and Cancel buttons, no sticky preview line, undo/redo of every input edit, clear plot | S8 | builder, validator | [x] |
| S12 | Navigation help and mobile | On-screen tilt, rotate, top view and back-to-plot controls with a how-to-move card; a phone layout with a bottom sheet | S11 | builder, validator | [x] |
| S13 | Envelope edges and design tint | Outline edges on each envelope step; the design massing reads true orange over the envelope in photoreal | S9 | builder, validator | [x] |
| S14 | Self-hosted Draco decoder | Photoreal requests go only to the site and Google's tile host | S9 | builder, validator | [x] |

**Human-review checkpoints:** C1 plan approval (now). C2 morning review at 09:30 IST 22 Dec (S0-S4 results). C3 approval before S7 (repo, push, deploy). C4 S9 go/no-go at 23 Dec 12:00 IST. C5 code freeze 23 Dec 18:00 IST. C6 candidate reviews every submission field before `submit_application`.

<details>
<summary>Build order (slice dependency graph)</summary>

```mermaid
flowchart LR
  S0[S0 Scaffold] --> S1[S1 Map and drawing]
  S0 --> S3[S3 Rule engine core]
  S2[S2 Site data] --> S5
  S1 --> S5[S5 Live envelope]
  S3 --> S5
  S3 --> S4[S4 Design core]
  S4 --> S6[S6 Designs on map]
  S5 --> S6
  S6 --> S7[S7 Deploy v1, gated]
  S6 --> S8[S8 Hardening and polish]
  S7 --> S9[S9 Photoreal, stretch, gated]
  S7 --> S10[S10 Repo README]
  S8 --> S10
  S8 --> S11[S11 Drawing recovery]
  S11 --> S12[S12 Navigation and mobile]
  S9 --> S13[S13 Envelope edges and tint]
  S9 --> S14[S14 Self-hosted Draco]
```

Overnight wave 1: S0 and S2 in parallel. Wave 2: S1 and S3 in parallel. Wave 3: S4 (and S5 if S1, S2 and S3 pass validation).

</details>

## Architecture at a glance

```mermaid
flowchart TD
  UI[React panels: inputs, rules, designs] --> ST[App state: plot, road edges, type, floors]
  MAP[MapLibre map + terra-draw] --> ST
  ST --> CORE[Pure TS core: compute input to result]
  DATA[Static GeoJSON: buildings, roads, stations, zone] --> MAP
  DATA --> CORE
  RULES[Rule data with clauses: plan art. 17, Reg 55, Reg 33] --> CORE
  CORE --> ENV[Envelope bands]
  CORE --> DES[Designs A and B + checklists]
  ENV --> MAP
  DES --> MAP
  DES --> UI
  TILES[OpenFreeMap base tiles, live] --> MAP
```

---

<details>
<summary>Deep dive: architecture and data model</summary>

### Core contract (src/core, pure, no DOM)

`compute(input: SiteInput): SiteResult`, deterministic. It runs in one animation frame (target < 16 ms median for a 20-vertex plot).

- `SiteInput`: `plot` (lon/lat ring), `roadEdges` (edge index, road name, width m, width source: tag | lanes | class | user), `type` (condo | hotel | office), `floorsOverride` (A?, B?), `disabledRules` (preview only), `stationDistanceM`, `insideZone` (inside | partial | outside).
- `SiteResult`: `plotAreaM2`, `rules[]` (id, Thai name, English name, value, unit, applies: yes | no | info, source doc + clause, reason), `envelope` (ordinary and high-rise sets of height bands, each band = base m, top m, metric polygon), `maxGfaM2`, `designs[A,B]` (floors[] with area, GFA, FAR, height, footprint, open space, units/rooms, checklist[]), `warnings[]`.

### Geometry method

- Project lon/lat to a local metric plane (equirectangular at the plot centroid). Error is under 0.1% at plot scale.
- Per-edge setback: for each edge i, offset the open segment by d_i with round ends (Clipper2 open-path offset), union all, subtract from the plot. Every remaining point is at least d_i from edge i, and concave plots work.
- Height bands every 1 m up to the cap. In each band, the setbacks depend on height:
  - Side edges: 2 m below 9 m, 3 m from 9 m to below 23 m (Reg 55 ข้อ 50, walls with openings assumed). For a high-rise: 6 m (Reg 33 ข้อ 4).
  - Road edges: the larger of the ข้อ 41 setback (converted from centreline or road boundary to the plot edge) and h/2 − W, from the 2x plane (ข้อ 44: distance to the far road boundary ≥ h/2). Corner plots measure to the wider road (ข้อ 46).
- Two envelopes: ordinary (up to 23 m) and high-rise (above 23 m, only if the road is ≥10 m and frontage ≥12 m, Reg 33 ข้อ 2). The high-rise one is empty, with the reason, when access fails.
- Max GFA = plot area × 8 (art. 17). The Reg 33 ข้อ 5 cap of 10 never binds in ย.10, so it shows only as a passing check.

### Rule data (src/core/rules/data.ts)

One typed table. Each entry has its id, value, unit, Thai and English names, document, clause, a source URL, and a confidence flag: primary | secondary. Sources: `research/zoning.md`, `research/building-code.md`, `research/sources/*.txt`.

### Site data (public/data)

- `buildings.geojson`: Overture buildings in the ย.10-7 bbox plus a 300 m margin. `height_m` comes from `height`, else `num_floors` × 3 m, else 9 m, with `height_source` set.
- `roads.geojson`: OSM highway ways with name, class, `width_m` from `width`, else `lanes` × 3.2, else a class default, with `width_source` set.
- `stations.geojson`: BTS/MRT platforms (or station nodes, flagged).
- `zone-y10-7.geojson`: the ย.10-7 boundary traced from the annex text over OSM roads, with the annex text quoted in its properties.
- `README.md`: provenance, licences (ODbL attribution), extraction dates, commands.

</details>

<details>
<summary>Deep dive: per-slice build detail</summary>

### S0. Scaffold
- **What to build:** Vite + React + TypeScript app with the approved dependencies, npm scripts (`dev`, `build`, `typecheck`, `test`, `e2e`), Vitest and Playwright configs, `src/core/geo/projection.ts` and `src/core/geo/units.ts` (m² to rai-ngan-wah: 1 rai = 1,600 m², 1 ngan = 400 m², 1 wah² = 4 m²). `.gitignore` keeps `.secrets/`, `node_modules/`, `.venv/`, `dist/`.
- **Acceptance criteria:**
  - [ ] `npm run build` and `npm run typecheck` pass.
  - [ ] Unit tests: projection round-trip error < 1 cm at 1 km; a 40 × 60 m rectangle reads 2,400 m² ± 1; 2,400 m² reads 1 rai 2 ngan 0 wah².
  - [ ] `git check-ignore .secrets/access-key` passes.
- **Blocked by:** none. **Tier:** balanced. **Parallel:** yes (with S2).
- **Validation:** `npm run typecheck && npm test && npm run build && git check-ignore .secrets/access-key`

### S1. Map and plot drawing
- **What to build:** a full-screen MapLibre map with an OpenFreeMap style, pitched 3D view centred on Asok / Phrom Phong, and terra-draw polygon drawing with vertex editing. A side panel shows the plot area live. A test hook `window.__site.setPlot(ring)` exists for e2e tests.
- **Acceptance criteria:**
  - [ ] The user draws a polygon of any shape, then drags vertices. The area updates during the drag.
  - [ ] A self-intersecting polygon is refused with a message.
  - [ ] Playwright: the map canvas renders, `setPlot` with an L-shaped ring shows the expected area ± 1 m², and a screenshot is saved to `e2e/screenshots/s1.png`.
- **Blocked by:** S0. **Tier:** balanced. **Parallel:** yes (with S3).
- **Validation:** `npm run typecheck && npm test && npx playwright test e2e/s1.spec.ts`

### S2. Site data
- **What to build:** extraction scripts in `scripts/data/` and their outputs in `public/data/`, per the data model above. Buildings come from Overture (`overturemaps` CLI in a local `.venv`). Roads and stations come from one small developer-time Overpass query, which the usage policy allows, and are never called from the site. Trace the zone boundary from the annex text in `research/sources/bkk-comprehensive-plan-2556.txt` (search `ย.๑๐-๗`) over OSM road geometry.
- **Acceptance criteria:**
  - [ ] All four GeoJSON files exist, parse, and have valid geometries.
  - [ ] Every building has `height_m` and `height_source`, and every road has `width_m` and `width_source`. The README reports the share of real versus estimated values.
  - [ ] Phrom Phong BTS is within 25 m of the zone boundary (it stands over Sukhumvit Road, the zone's north edge). The zone contains the midpoint of Soi Sukhumvit 22, and does not contain a point north of Sukhumvit Road or a point on Ratchadaphisek Road. (Amended 2026-12-22, see Amendments.)
  - [ ] Roads drawn as two one-way carriageways carry a measured right-of-way width (`width_source: measured`), not one carriageway's width.
  - [ ] Total gzip size of `public/data` < 10 MB.
- **Blocked by:** none. **Tier:** balanced. **Parallel:** yes.
- **Validation:** `node scripts/data/validate.mjs` (checks the four criteria and prints the counts)

### S3. Rule engine and envelope core
- **What to build:** `src/core/rules/data.ts`, `src/core/geo/setback.ts`, `src/core/envelope.ts` and `src/core/compute.ts` (envelope part), per the deep dive. Every rule carries its clause.
- **Acceptance criteria:**
  - [ ] Rectangle 40 × 60 m, road edge on a 12 m road, others plain: the band at 5 m has the setbacks 1.2 m (road, ข้อ 41: 1/10 × 12) and 2 m (sides), checked by area against a hand calculation.
  - [ ] Concave L-shaped plot: a test samples 2,000 points and finds that every point in the buildable polygon is at least d_i from edge i, and that no point outside it inside the plot is.
  - [ ] ข้อ 41 conversion tested for road widths 5, 8, 12 and 25 m.
  - [ ] 2x plane: for a band at height h, every point is ≥ h/2 from the far road boundary.
  - [ ] Road 8 m or frontage 10 m: the high-rise envelope is empty, and the reason cites Reg 33 ข้อ 2.
  - [ ] Every rule in the result has a document and a clause.
  - [ ] `compute` median < 16 ms on a 20-vertex plot (Vitest timing test).
- **Blocked by:** S0. **Tier:** deep. **Parallel:** yes (with S1).
- **Validation:** `npm run typecheck && npx vitest run src/core`

### S4. Design and checklist core
- **What to build:** designs A and B per type in `src/core/designs.ts` and `src/core/checklist.ts`.
  - A: the top floor deck stays under 23 m (floor-to-floor: condo 2.8 m, hotel 3.2 m, office 3.8 m, all labelled as assumptions). Each floor fits its envelope band. The footprint shrinks by a uniform inset until open space passes.
  - B: floors are added inside the high-rise envelope until FAR, OSR or the envelope stops them.
  - The floor override changes the floor count.
  - The checklist covers: FAR (art. 17), plan OSR 4% and planting 50% of open space, national open space (Reg 55 ข้อ 33 / Reg 33 ข้อ 6), side and road setbacks, the 2x plane, the high-rise class and access, the extra-large class, FAR ≤10 (Reg 33 ข้อ 5), hotel rooms over 80, office over 10,000 m² (with the road or station exception), and info notes for parking and EIA (secondary source).
- **Acceptance criteria:**
  - [ ] The floor table sums to the GFA within 0.5 m², and FAR = GFA / plot area.
  - [ ] Design A's height is < 23 m for each type. Design B fails high-rise access on an 8 m road.
  - [ ] Raising A's floors to 9 (condo) flips the high-rise checks.
  - [ ] Each checklist item shows the measured value, the limit, pass/fail and the clause.
- **Blocked by:** S3. **Tier:** deep. **Parallel:** yes (with S5 if S5 is unblocked).
- **Validation:** `npm run typecheck && npx vitest run src/core`

### S5. Live envelope on the map
- **What to build:** click a plot edge to mark it as a road edge. The width and name are pre-filled from the nearest road in `roads.geojson` within 30 m, labelled "estimated", and editable. Add the type selector, a rules panel (value, Thai name, clause, applies or not) with a per-rule "preview without this rule" switch, and the envelope as stepped translucent `fill-extrusion` bands. Show the context buildings (white extrusions, estimated heights lighter), the zone outline, the stations, a zone banner (inside, partial or outside), and the nearest station distance. Recompute on every edit, throttled to animation frames.
- **Acceptance criteria:**
  - [ ] Changing the road width, the type or a vertex updates the envelope and the panel with no reload.
  - [ ] Switching off one rule in preview visibly changes the envelope.
  - [ ] Playwright: set a plot, mark a road edge, change the type and the width, and assert that the panel values change. Screenshots go to `e2e/screenshots/s5-*.png`.
- **Blocked by:** S1, S2, S3. **Tier:** deep. **Parallel:** no.
- **Validation:** `npm run typecheck && npm test && npx playwright test e2e/s5.spec.ts`

### S6. Designs on the map
- **What to build:** cards for A and B (floors stepper, GFA, FAR, height, units or rooms, checklist, expandable floor table), solid massing inside the translucent envelope, and a highlight on the selected design.
- **Acceptance criteria:**
  - [ ] Stepping the floors past a limit turns the matching checks red, live.
  - [ ] The floor table sum equals the card's GFA.
  - [ ] Playwright covers the above, with screenshots.
- **Blocked by:** S4, S5. **Tier:** balanced. **Parallel:** no.
- **Validation:** `npm run typecheck && npm test && npx playwright test e2e/s6.spec.ts`

### S7. Deploy v1 (gated, checkpoint C3)
- **What to build:** after the candidate approves, run `git check-ignore .secrets/access-key`, scan the tree for the access key, create the public GitHub repo, push, and connect Cloudflare Pages (Git integration in the dashboard, done by the candidate, or `wrangler pages deploy` if approved).
- **Acceptance criteria:**
  - [ ] The live URL returns HTTP 200 with no sign-in, and the Playwright smoke test passes against it.
  - [ ] A key scan of the pushed tree and history finds nothing.
- **Blocked by:** S6. **Tier:** balanced. **Parallel:** with S8.
- **Validation:** `curl -sI <live-url> | head -1 && BASE_URL=<live-url> npx playwright test e2e/smoke.spec.ts`

### S8. Hardening and client polish
- **What to build:**
  - Bad input: self-intersecting plot, under 3 vertices, a plot under 100 m², a plot over 5 ha, a plot partly or fully outside the zone, no road edge, a road width that is zero, negative or not a number.
  - Three demo plots: an irregular plot on Sukhumvit Road, a plot on a narrow soi, and a corner plot.
  - Legend, attribution (© OpenStreetMap contributors, Overture Maps Foundation, OpenFreeMap), a clean visual design, and loading and error states.
  - Performance: 60 fps vertex drag on a laptop.
- **Acceptance criteria:**
  - [ ] A Playwright "break it" suite covers every bad input above, with no uncaught error in the console.
  - [ ] Each demo plot loads in one click.
  - [ ] The production bundle (excluding data) is < 2 MB gzip.
- **Blocked by:** S6. **Tier:** deep. **Parallel:** with S7.
- **Validation:** `npm run typecheck && npm test && npm run build && npx playwright test`

### S9. Photoreal toggle (stretch, gated, checkpoint C4)
- **What to build:** only if S7 is live by 23 Dec 12:00 IST and the candidate approves creating a domain-restricted Google Map Tiles key. Add a toggle for Photorealistic 3D Tiles with the required Google attribution. Pick the library at that time. The default view stays the massing model.
- **Acceptance criteria:**
  - [ ] The toggle works on the live URL, and the default view does not depend on the key.
- **Blocked by:** S7. **Tier:** balanced.
- **Validation:** `BASE_URL=<live-url> npx playwright test e2e/photoreal.spec.ts`

### S10. Repo README
- **What to build:** a repo `README.md` with four sections: Setup, Method, Sources (data and rule clauses), Known limits. No submission write-up.
- **Acceptance criteria:**
  - [ ] All four sections exist, and the setup commands run on a clean clone.
- **Blocked by:** S7, S8. **Tier:** balanced.
- **Validation:** `grep -c -E '^## (Setup|Method|Sources|Known limits)$' README.md` prints 4.

### S11. Drawing recovery (added 23 Dec after candidate review)
- **What to build:** a corner that would make the plot cross itself is refused when it is clicked, and the drawing stays. Undo corner while drawing. Cancel drawing, which brings back the plot from before. Undo and redo for every input edit. A Clear plot button.
- **Acceptance criteria:**
  - [ ] Each refused click or close keeps the corners placed so far and says why: a crossing or touching edge, under 3 corners, or an area out of range.
  - [ ] Draw plot keeps the old plot until the new one is accepted. Cancel or Escape restores it exactly.
  - [ ] Undo and redo cover the plot, road edges, type, rules and floors, at one step per user action. The keys never act inside text fields.
  - [ ] A Finish plot button closes the plot by click or tap. The preview edge never stays stretched once the pointer leaves the map.
  - [ ] Every case above is in a Playwright test.
- **Blocked by:** S8. **Tier:** deep.
- **Validation:** `npm run typecheck && npm test && npm run build && npx playwright test`

### S12. Navigation help and mobile (added 23 Dec after candidate review)
- **What to build:**
  - On-screen view controls: tilt up and down, rotate, top view and 3D view, and back to the plot.
  - A short "How to move the map" card for mouse, trackpad, keyboard and touch.
  - A phone layout: the sidebar becomes a collapsible bottom sheet, and the results and legend collapse.
- **Acceptance criteria:**
  - [ ] Each view control changes the camera as named, and the card lists the gestures that really work.
  - [ ] At 390x844 and 360x740 with touch, nothing scrolls sideways, at least 40% of the map stays visible with the sheet collapsed, main tap targets are at least 44 px, the attributions stay visible, and a plot can be drawn by tapping.
  - [ ] Desktop layout and every existing test unchanged.
- **Blocked by:** S11. **Tier:** balanced.
- **Validation:** `npm run typecheck && npm test && npm run build && npx playwright test`

### S13. Envelope edges and design tint (added 23 Dec, candidate-approved)
- **What to build:** an edge line at each envelope's footprint and at the top of each height step, in both looks. While photoreal is on with a design shown, the massing reads true orange.
- **Acceptance criteria:**
  - [ ] The outlines follow the envelope visibility switches, rule previews and the type change. A corner drag does not slow down.
  - [ ] The design A massing colour is checked in a screenshot in both looks.
- **Blocked by:** S9. **Tier:** balanced. **Parallel:** in its own worktree (branch envelope-look).
- **Validation:** `npm run typecheck && npm test && npm run build && npx playwright test`

### S14. Self-hosted Draco decoder (added 23 Dec, candidate-approved)
- **What to build:** serve the Draco decoder and the loaders.gl worker files from the site's own build, loaded only when photoreal turns on.
- **Acceptance criteria:**
  - [ ] With photoreal on, every request goes to the page's origin or tile.googleapis.com, and a Draco-compressed tile decodes. An e2e test checks both.
  - [ ] The default bundle grows by under 2 kB gzip.
- **Blocked by:** S9. **Tier:** balanced. **Parallel:** in its own worktree (branch draco-selfhost).
- **Validation:** `npm run typecheck && npm test && npm run build && npx playwright test`

</details>

<details>
<summary>Relevant and new files</summary>

**Existing (touched):**
- `.gitignore`: add `.venv/`, `dist/`, `e2e/screenshots/` (keep `.secrets/`).
- `DECISIONS.md`: every build-time call.

**New:**
- `package.json`, `vite.config.ts`, `tsconfig*.json`, `playwright.config.ts`, `index.html`: S0.
- `src/core/**`: S0 (geo), S3 (rules, setback, envelope), S4 (designs, checklist).
- `src/map/**`, `src/ui/**`, `src/App.tsx`: S1, S5, S6, S8.
- `scripts/data/**`, `public/data/**`: S2.
- `e2e/*.spec.ts`: S1, S5, S6, S8.
- `README.md`: S10.

</details>

<details>
<summary>Team and agent map</summary>

| Slice | Builder | Validator | Parallel? | File ownership |
|-------|---------|-----------|-----------|----------------|
| S0 | builder (balanced) | validator | yes, with S2 | root configs, `src/core/geo/*` |
| S1 | builder (balanced) | validator | yes, with S3 | `src/map/*`, `src/ui/PlotPanel*`, `src/App.tsx`, `e2e/s1*` |
| S2 | builder (balanced) | validator | yes | `scripts/data/*`, `public/data/*` |
| S3 | builder (deep) | validator | yes, with S1 | `src/core/rules/*`, `src/core/geo/setback*`, `src/core/envelope*`, `src/core/compute*` |
| S4 | builder (deep) | validator | yes, with S5 | `src/core/designs*`, `src/core/checklist*` |
| S5 | builder (deep) | validator | no | `src/map/*`, `src/ui/*`, `src/state/*`, `e2e/s5*` |
| S6 | builder (balanced) | validator | no | `src/ui/Design*`, `src/map/designLayer*`, `e2e/s6*` |
| S7 | orchestrator with candidate | validator | with S8 | git remote, CI and Pages config only |
| S8 | builder (deep) | validator | with S7 | `src/ui/*`, `src/map/*`, `e2e/break*` |
| S9 | builder (balanced) | validator | no | `src/map/photoreal*` |
| S10 | builder (balanced) | validator | no | `README.md` |

Each builder gets a fresh context with: this plan, `CONTEXT.md`, the relevant research digest, and the clause texts it needs. Builders make local commits only. No builder pushes, deploys, creates links or adds a dependency outside the approved list.

</details>

<details>
<summary>Key terms (domain glossary)</summary>

| Term | Meaning |
|------|---------|
| Plot | The land parcel drawn on the map, any polygon. |
| Road edge | A plot edge the user marks as facing a public road, with that road's width. |
| FAR | Total floor area ÷ plot area. ย.10: max 8. |
| OSR | Open space ÷ total floor area. ย.10: min 4%, half of it planted. |
| Envelope | The stepped 3D space allowed after every rule; ordinary (< 23 m) and high-rise sets. |
| High-rise | Height ≥ 23 m to the roof-deck floor (Reg 33 ข้อ 1). |
| Extra-large | ≥ 10,000 m² total or on one floor (Reg 33 ข้อ 1). |
| 2x plane | Height at any point ≤ 2 × distance to the far road boundary (Reg 55 ข้อ 44). |
| Design A / B | Low-rise under 23 m / high-rise, both inside the envelope. |

**Source of truth:** `specs/bangkok-buildable-envelope/CONTEXT.md` (glossary and decisions) · `DECISIONS.md` (dated decision log; it replaces separate ADR files per CLAUDE.md).

</details>

---

## Questionables

<details>
<summary>AS1. The plot's road edge lies on the near road boundary, with no road-widening line.</summary>

The 2x plane and the ข้อ 41 setbacks are converted from the road width on that basis. Roads in the plan's ก/ข lists count at their planned width (art. 36). This is not modelled and is listed as a known limit.

</details>

<details>
<summary>AS2. Side walls are assumed to have openings (2 m / 3 m setbacks), not solid walls (0.5 m or on the boundary).</summary>

Conservative and the common condo case. Solid-wall options are a note, not an input.

</details>

<details>
<summary>AS3. Floor-to-floor heights and unit sizes are design assumptions.</summary>

Condo 2.8 m, average unit 35 m², net/gross 0.70. Hotel 3.2 m, room 30 m², net/gross 0.60. Office 3.8 m. All labelled in the UI.

</details>

<details>
<summary>AS4. GFA = the sum of the floor plates, with parking included and no deductions.</summary>

Reg 33 ข้อ 1 gives no parking exemption. Parking demand is shown as info from a secondary source.

</details>

<details>
<summary>AS5. The 6 m high-rise setback is taken to satisfy the 6 m fire-access ring.</summary>

The ring must be a clear way. We treat it as satisfied by the setback strip and state that in the checklist.

</details>

<details>
<summary>AS6. Height is measured to the roof-deck floor (Reg 33 ข้อ 1). Parapets and rooftop plant are ignored.</summary>

Reg 55 ข้อ 44 says "highest part". This is logged as a known difference.

</details>

<details>
<summary>AS7. Station distance is measured from the OSM platform geometry, or from the station node, flagged, when there is no platform.</summary>

Art. 37 measures from the platform boundary.

</details>

<details>
<summary>D1. Dependencies to approve now with the plan (no others without asking).</summary>

- npm: react, react-dom, maplibre-gl, terra-draw, terra-draw-maplibre-gl-adapter, clipper2-js, vite, @vitejs/plugin-react, typescript, @types/react, @types/react-dom, vitest, @playwright/test (with its Chromium download).
- Python, in a project `.venv`: overturemaps (for the S2 extract only).
- Later, separate approvals: wrangler (S7, only if Git integration is not used) and the photoreal library (S9).
- Added at C2 (2026-12-22 12:45 IST): clipper2-ts 3.0.1, replacing clipper2-js (S3 blocked on clipper2-js bugs; see Amendments).

</details>

## Risks

- R1. The access key appears in this session's transcript, which must stay raw. Share transcripts link-only, outside the public repo.
- R2. Bangkok building heights are sparse, so the context may look flat. Mitigation: floors × 3 m, else 9 m, with estimated heights shown lighter.
- R3. The hand-traced zone boundary may be off, and it does not exclude other-zone parcels inside it. Stated in the tool and the write-up.
- R4. Rule interpretation errors (ข้อ 41/44 conversions, AS1-AS7). Mitigation: each rule shows its clause, and the core tests use hand-calculated cases.
- R5. The Clipper2 open-path round offset may not behave as expected. Fallback: build each edge's capsule polygon by hand and union it with polygon-clipping (needs approval).
- R6. OpenFreeMap outage during review. Fallback: a self-hosted PMTiles extract of Bangkok (needs approval).
- R7. Slippage. Cut order: S9, then S8 polish items, never S0-S7.
- R8. The 2013 plan's 5-year term was extended and the 4th revision is pending. The tool states the plan version and date.

## Amendments

<details>
<summary>2026-12-22T02:08+05:30 — Plan created</summary>

First version, from the interview Q5-Q12 and research passes 1-2.

</details>

<details>
<summary>2026-12-22T02:16+05:30 — Scope trimmed (ponytail pass)</summary>

Cut bonus FAR inputs (now N7), the station 500 m rings, the "Method and sources" panel, lazy data loading, and AS8. S10 shrinks from a submission fact pack to the repo README. Max GFA drops the ข้อ 5 cap from the formula, because FAR 8 never reaches 10.

</details>

<details>
<summary>2026-12-22T02:35+05:30 — Overnight build deviations (S0, S2)</summary>

- S0: `.npmrc` sets `legacy-peer-deps=true`. npm had auto-installed `@angular/core` and `@angular/common` as peers of `clipper2-js`. They are outside D1 and unused, so they are removed.
- S2: Overpass returned HTTP 502 on the one allowed query. Roads come from Overture `segment` and stations from Overture `infrastructure` (not `place`: it had only noisy points, while `infrastructure` has BTS platform polygons for art. 37).
- S2: the zone follows the annex text, which puts the west edge 200 m east of Ratchadaphisek and the south edge 200 m north of Rama IV. The plan's earlier summary "Ratchadaphisek to Rama IV" missed both strips.
- S2: the criterion "the zone contains Phrom Phong BTS" contradicted the annex (the station stands over Sukhumvit Road, the north edge). It now reads: the station is within 25 m of the boundary, the zone contains the midpoint of Soi 22, and it excludes Ratchadaphisek Road.
- S2: roads drawn as two carriageways get a measured right-of-way width. One carriageway's 9.6 m would fail the 10 m high-rise access rule on Sukhumvit.

</details>

<details>
<summary>2026-12-22T05:21+05:30 — S3 blocked at C2 (polygon boolean engine)</summary>

- Risk R5 came true. clipper2-js 1.2.4 is the latest release, and it failed three validation cycles with a new failure each time:
  - Cycle 1: wrong shapes on rotated plots (343 of 360 rotations through compute).
  - Cycle 2: wrong shapes on notched plots.
  - Cycle 3: `Union` hangs (about 1 in 310 notched plots) and agreeing runs miss area with no warning.
- The workarounds are union-first, sub-grid shifts and checked runs. They removed every wrong shape the validators found, but they cannot stop a hang inside a synchronous library call.
- S3 stays [f] and uncommitted (working tree, `src/core/**`). The rule data, the clause interpretations, the 2x plane by half-plane cuts and the tests all passed review. Only the boolean step fails.
- S4 and S5 are not started.
- Decision needed at C2:
  - O1: approve a replacement engine (R5: polygon-clipping, or the researcher's ranked pick).
  - O2: stay within D1. Run `compute` in a Web Worker with a timeout, and fix C3 (return the largest checked run, add a tightness check).
- Evidence: `runs/2026-12-22-overnight/findings/S3.md`, `S3-cycle2.md`, `S3-cycle3.md`.

</details>

<details>
<summary>2026-12-22T14:22+05:30 — C2 resolved: clipper2-ts, S3-S5 complete</summary>

- O1 taken. The candidate replied "keep going" to the approval question, and D1 gains clipper2-ts 3.0.1. clipper2-js is removed. S3 passed on cycle 4: no hang in more than 50,000 new calls, and no silent missing area (`findings/S3-cycle4.md`).
- S4 and S5 were built in parallel with the S3 swap and validated after it. S3 and S4 share a commit, because both edit `types.ts` and `compute.ts`.
- S5 changes against the plan:
  - A "Mark roads" mode: a click on the edge midpoint must mark the road, not insert a corner.
  - Road estimates refresh on every plot edit.
  - Only roads on the outer side of an edge count.
- Follow-ups carried to S6/S8:
  - S4 W1-W6: the access note, planting as info, floor and band heights, a capped B named high-rise, test coverage, a 17 ms corner plot.
  - S5 W3, W4, W7-W9: buildings overlapping the plot, the sidebar fold, a kept road name, the hint text, test coverage.
  - S3 W7, W11: tilted frontage lines; crafted duplicate pieces.

</details>

<details>
<summary>2026-12-22T17:12+05:30 — S7 deployed: Workers static assets, public repo</summary>

- C3 approved by the candidate. Repo: https://github.com/Dragon-hearted/bangkok-buildable-envelope (public, `main` pushed at d0ef381). Live URL: https://bangkok-buildable-envelope.devanshurana4492.workers.dev.
- Deviation: Cloudflare Workers static assets, not Pages. In wrangler 4.176.2, `pages project create` made a Workers project, and Pages is now part of Workers. The URL is on `workers.dev`, and its subdomain comes from the Cloudflare account email.
- That command also ran a setup step that installed `@cloudflare/vite-plugin` (not approved) in the scratch publish copy, then deployed. I undid that. The site was redeployed from a clean install, with the repo's own build and a minimal `wrangler.jsonc` (assets only, no Worker script). Cloudflare reported no changed assets, so the app files were already identical.
- Checks: HTTP 200 with no sign-in. The four data files and the bundle return 200. Against the live URL, the smoke test passes, and so do the S1, S5 and S6 e2e suites (10 tests). Key scan of the tree, all commits, commit messages and both builds: no match.
- Redaction: a new commit only, because the candidate kept the Gmail address as commit author.

</details>

<details>
<summary>2026-12-22T20:15+05:30 — S8 complete after 4 validation cycles</summary>

- Each cycle failed on a different blocker. Cycle 1: a 200-corner plot froze the page. Cycle 2: the fix threw uncaught errors after a corner delete at the cap. Cycle 3: a drag released over a panel left the corner stuck (present since S1). Cycle 4 passed (`findings/S8*.md`).
- Changes against the plan:
  - Plots are capped at 40 corners.
  - Mid-drag frames skip the design rebuild when the last full compute took over 12 ms, and the designs are marked as waiting.
  - Core gains `compute(input, opts?)` with an optional `opts.designs`; without options, behaviour is unchanged.
  - Plan IDs are removed from every UI string (text only).
- Measured: bundle 575 KB gzip (limit 2 MB). Demo drags hold 58-60 fps when run alone. A 40-corner drag holds 53.5 fps on the GPU. 239 unit tests and 51 e2e tests pass.
- D1 gains wrangler 4.176.2 as a dev dependency (approved at C3).
- Follow-up: a right-click during a drag, then a release over a panel, still leaves the corner stuck until the next click (pre-existing). Core note strings print whole m².

</details>

<details>
<summary>2026-12-22T22:38+05:30 — Live URL moved to plot-envelope.pages.dev</summary>

- At the candidate's request, the site moved to https://plot-envelope.pages.dev, a classic Cloudflare Pages project. The old Workers address was deleted after the new one passed its checks, and it returns 404.
- wrangler 4.176.2 hands Pages commands to Workers unless `--force` is passed, so the create and deploy commands use it. `wrangler.jsonc` is now a Pages config.
- Checks: every file returns 200, and 47 e2e tests pass against the new URL. The deploy came from a clean clone of f9e7b34, so the uncommitted S9 work stayed out.

</details>

<details>
<summary>2026-12-22T23:56+05:30 — S9 photoreal toggle built, validated and live</summary>

- The plan expected deck.gl's interleaved mode. It needs `map.transform`, which maplibre-gl 6 removed, so S9 uses the non-interleaved `MapboxOverlay`, with deck's canvas behind MapLibre's and the MapLibre base layers and background hidden while it is on. Camera sync matches `map.project` to within 0.01 px.
- deck.gl and loaders.gl brought in 11 `npm audit` advisories. `overrides` for fflate 0.7.5 and image-size 2.0.3 bring the count back to 0.
- Two validation cycles: S9.md (PASS, 5 warnings, fixed by the builder) and S9-cycle2.md (PASS, 3 warnings). The orchestrator fixed N1 and N2 in CSS. N3, more tests, is a follow-up.
- Added beyond the plan: a 20 s load timeout, a check on each tileset file, and the plain text "Google Maps" in place of a logo.
- Live on https://plot-envelope.pages.dev at 07343fc. The live check passed. A 60 s probe loaded 65 tileset and 260 tile files, all 200, with no errors, and showed the real Sukhumvit scene under the plot. Under software rendering, the detail arrives in 20-30 s.
- Follow-ups: the high-rise envelope is hard to see over the imagery, and the Draco decoder could be self-hosted.

</details>

<details>
<summary>2026-12-23T01:26+05:30 — S9 fix: photoreal height and envelope visibility</summary>

- The candidate saw the map and the photoreal view drift apart. The cause: loaders.gl shares one default model matrix between tilesets, and the 31.242 m geoid lift was added to it on each switch-on (31, 62, 94 m). Each tileset now gets its own lifted matrix. A regression test fails on the old code.
- While photoreal is on, the envelopes take deeper colours and higher opacity, so the high-rise envelope reads over the imagery. The standard look is unchanged.
- Validated in S9-cycle3.md (PASS, 2 warnings). Live at 150b953: three switch-ons, every drawn tile lifted 31.242 m each time, 0.00% pixel change.

</details>

<details>
<summary>2026-12-23T03:00+05:30 — S11 drawing recovery added and built</summary>

- Added after the candidate's review. A self-crossing drawing was only refused on close, and then thrown away. Draw plot deleted the plot at once. There was no undo, no clear and no Finish button, and the preview edge stayed stretched off the map.
- Built:
  - a per-click crossing check that keeps the drawing;
  - Undo corner, Finish plot and Cancel, with keys;
  - the old plot kept until a new one is accepted;
  - snapshot undo and redo of every input, capped at 100 steps;
  - Clear plot;
  - a 10 px mouse and 22 px touch close distance (terra-draw's default was 40 px).
- Two validation cycles:
  - S11.md: PASS, 4 warnings, all fixed by the builder.
  - S11-cycle2.md: PASS, 1 warning, N1: on a mouse plus touchscreen device, a far tap can close the plot. It goes to S12.
- e2e/break-perf.spec.ts now runs in its own Playwright project after the others. Under CPU contention its compute count failed on HEAD too, so this is not an S11 regression.

</details>

<details>
<summary>2026-12-23T13:55+05:30 — S12 navigation help and phone layout</summary>

- Built:
  - view buttons in a MapLibre control: tilt by 15°, rotate by 30°, 2D, 3D, Back to plot;
  - a Help card listing only gestures that were checked, with Touch first on phones;
  - a phone layout at `(max-width: 760px), (max-height: 500px)`: a bottom sheet that folds by itself while drawing, a side panel when the phone is sideways, a one-line results strip, the legend folded, attributions above the sheet, and 44 px targets;
  - the S11 N1 far-tap fix.
- Beyond the brief:
  - double-click zoom works again outside drawing (terra-draw had switched it off);
  - a right-drag or Ctrl+drag from a plot corner now rotates the map, as the Help card says;
  - from 761 to 1199 px the zone banner sits above the results card.
- Two validation cycles:
  - S12.md: FAIL, 1 critical (C1: attribution over the view buttons with the sheet open) and 5 warnings, all fixed.
  - S12-cycle2.md: PASS, 2 minor warnings left as follow-ups. N1: very short 320 px windows still overlap. N2: at 568x320 an open legend next to an open results card shows only its header.
- The cycle-1 validation ran from about 04:20 to 13:20 IST, far over plan. Later validations had a hard timebox.

</details>

<details>
<summary>2026-12-23T14:08+05:30 — S14 self-hosted Draco decoder, and parallel worktrees</summary>

- At the candidate's request the last fixes ran in parallel. Each ran in its own git worktree, based on a test-ports commit: `PW_DEV_PORT` and `PW_PHOTOREAL_PORT` move the Playwright ports, so no checkout reuses another's dev server.
- S14: photoreal fetched `draco-worker.js` from unpkg.com and the Draco decoder from gstatic.com whenever a tile was Draco-compressed. With Draco fixture tiles and those hosts blocked, the view failed. It now uses the files @loaders.gl/draco 4.5.5 ships (its worker and the Draco 1.5.5 decoder), emitted by Vite and loaded only when photoreal is on. The default bundle is unchanged.
- A new test with Draco-compressed fixture tiles blocks every host except the site and tile.googleapis.com, then loads a demo and zooms. It fails on the old code.
- `third-party-licenses.txt` serves the Apache-2.0 and MIT texts.
- Two validation cycles:
  - S14.md: FAIL. C1: the README gave version 1.5.6. W1: no licence texts were served. Both fixed.
  - S14-cycle2.md: PASS.
- `@loaders.gl/draco` remains a transitive dependency imported by path. Declaring it in package.json would need approval.
- Live check at b61e602: with real tiles over the Sukhumvit demo, none of the 40 glb files checked was Draco-compressed (no `KHR_draco_mesh_compression`), and no decoder file was requested. Photoreal was `on` with all 84 drawn tiles lifted 31.242 m, 0 page errors, and requests to tile.googleapis.com and the site only. So S14 is a safeguard for Draco tiles; it changes nothing that this area's tiles load today.

</details>

<details>
<summary>2026-12-23T14:55+05:30 — S13 envelope outline edges and true-orange design massing</summary>

- Each envelope gets solid fill-extrusion rims in its own hue, at the footprint, the top of each real height step and the roof. MapLibre's line layers lie flat on the ground, so they could not draw these 3D edges.
- On the 2x-plane slope there is a closed floor outline every 10 m.
- While a design is shown, the envelope fills drop to a faint wash and the rims carry the shape. The massing now reads orange in both looks: hue 41.7 on the map and 42.1 on photoreal, against 38.9 with no envelope. Before the fix it was 49 to 60.
- Two validation cycles:
  - S13.md: FAIL, C1. The high-rise slope contours were loose stripes; they became closed rings.
  - S13-cycle2.md: PASS, with 3 warnings:
    - the worst-case 40-corner drag gets about 21% fewer updates at the same fps;
    - from straight above, the rings look like hatching;
    - there are no vertical edges.
- Merged from branch envelope-look, with no conflicts.

</details>

## Metadata

<details>
<summary>Plan metadata (append-only)</summary>

- **created:** 2026-12-22T02:08+05:30
- **modified:** 2026-12-22T20:15+05:30
- **commits:** 96592a9 (S0), a5b2300 (S2), 2ceb21b (S1), b7ce20c (S3 + S4), 6ee8a03 (S5), ce4b345 (S6), d0ef381 (redaction, first push), 34d9916 (S7), abb34ef (S8), f9e7b34 (S10), a13021d (URL move), 07343fc (S9), 150b953 (S9 fix), 7aaf1f7 (S11), 78c4658 (S12), b9625bb (S14, merged), 1d4b358 (S13, merged)
- **agents:** orchestrator (main session), researcher x4 (zoning pass 1 and 2, building code, site and stack)
- **sessions:** the session that called start_assignment (transcript file in `~/.claude-tools/projects/-Users-<user>-testing-generalist-engineer-assignment/`)
- **back refs:** `context/full-brief.md`, `DECISIONS.md`
- **forward refs:** `/build-plan specs/bangkok-buildable-envelope/plan.md`
- **source artifacts:** specs/bangkok-buildable-envelope/CONTEXT.md, specs/bangkok-buildable-envelope/research/*.md, DECISIONS.md

</details>
