# Bangkok buildable envelope

A browser tool for a first look at a plot in Asok / Phrom Phong, Bangkok (zone ย.10-7), for developers and architects. You draw the plot, mark the edges that face a road and pick condo, hotel or office. It shows the rules that apply, the 3D space the building may fill, and up to two concept designs with pass/fail checklists, among the real buildings around the plot. It is a concept tool, not a permit check.

Live: https://plot-envelope.pages.dev (landing page), https://plot-envelope.pages.dev/app/ (the tool)

## Setup

You need:

- Node.js 22.18 or later (one test runs TypeScript in a worker thread). Deploying needs 22.19 or later, because wrangler asks for it.
- npm (tested with 10.9).
- Chromium from Playwright, only for the browser tests.
- Python 3.11 or later, only to rebuild the site data.

Run it on port 5183, the port the browser tests use:

```sh
npm ci
npm run dev -- --port 5183 --strictPort
```

Then open http://localhost:5183/app/ for the tool, or http://localhost:5183 for the landing page. Plain `npm run dev` uses Vite's default port, 5173.

The optional Photoreal 3D switch in the View menu needs a Google Map Tiles API browser key: put `VITE_GOOGLE_MAP_TILES_KEY=<your key>` in a `.env.local` file (gitignored) and restart the dev server or rebuild. Without it the switch is disabled and the rest of the tool works the same.

Test and build:

```sh
npm test                               # unit tests (Vitest)
npx playwright install chromium        # once
npx playwright test                    # browser tests; starts a dev server on port 5183 or reuses one;
                                       # the landing and photoreal tests build and serve the site themselves
npm run build                          # type check, then build into dist/
```

To run the smoke and landing page tests against a deployed site:

```sh
BASE_URL=https://plot-envelope.pages.dev npx playwright test smoke landing
```

The browser tests need internet access for the base map. One WebGL test has failed once in a parallel run against the live site and passed when run alone.

Deploy to Cloudflare Pages (needs a Cloudflare account; `npx wrangler login` once). The site is static files only. `--force` keeps the deploy on classic Pages, which serves the pages.dev address; without it, wrangler 4 hands the command to Workers:

```sh
npm run build
npx wrangler pages deploy dist --project-name plot-envelope --branch main --force
```

Rebuild the site data (not needed to run the app; the files are in `public/data/`):

```sh
python3 -m venv .venv && .venv/bin/pip install overturemaps==2.2.0
sh scripts/data/download.sh            # Overture release 2026-12-16.0
.venv/bin/python -I scripts/data/build.py
node scripts/data/validate.mjs
```

The build script also rewrites `public/data/README.md`. Overture keeps releases online for a limited time. If that one is gone, change `RELEASE` in `download.sh` and `build.py`; the output will then differ.

## Use

One panel on the left holds three steps: the plot, the road and building type, and the result. Details stay closed until you open them. Warnings always show in their step, also when its details are closed.

- **Draw a plot.** Press Draw plot, then click each corner on the map (tap on a touch screen). To close it, press Enter or Finish plot, or click the first corner. A click whose edge would cross or touch another edge, or that would pass 40 corners, is refused with the reason, and the corners placed so far stay. A close is refused the same way if the plot would cross itself, have under 3 corners, or fall outside 100 m² to 5 ha; the drawing stays open.
- **While drawing.** Undo corner, Backspace or Ctrl+Z (⌘Z) removes the last corner; Ctrl+Shift+Z (⌘⇧Z) puts it back. Cancel or Escape ends the drawing and brings back the plot from before, unchanged. From the third corner on, the panel shows the area inside the corners so far. The old plot stays until the new one is accepted, and its result says that it is the old plot's. Draw plot (to start over) and the demo plots are under More. Mark roads is off until the drawing ends.
- **Edit the plot.** Drag a corner to reshape it, or the middle of an edge to add a corner. The handles show when the pointer is near the plot, or after a tap on it. Right-click a corner to remove it. More opens Clear plot (which removes the plot and its road edges), the demo plots and the area in Thai units.
- **Mark the road.** Press Mark roads (the filled button while no road is marked), then click each plot edge that faces a public road. The edge under the pointer lights up before you click, with its number, and its road name once it is marked; a click on a marked edge unmarks it. The mode stays on for the next edge: press Done or Escape to go back to reshaping the plot. The step shows each road's name and width, with "est." for an estimate from the map data. Edit road opens the names and widths to check and correct, and the edge numbers, which mark an edge without the map; the edge of the number you point at or tab to lights up too.
- **Building type.** Pick Condo, Hotel or Office.
- **Read the result.** It shows the max floor area, then designs A and B with their floors, height and floor area. Click a design to see it on the map inside its own envelope. The button that says "All checks pass" or "1 check fails" opens that design's details: the floor count, which you can change, the areas, the checklist with the document and clause for each check, and the floor table.
- **Rules and allowed space.** This button under the designs opens the zone, the station distance, the height of both envelopes with the reasons, and every rule with its value, document and clause. "Preview without this rule" switches some rules off to show what they change. The result then says it is a preview, with a button that turns the rules back on.
- **Undo and Redo.** The buttons, Ctrl+Z (⌘Z) and Ctrl+Shift+Z (⌘⇧Z) or Ctrl+Y step back and forward through your inputs: the plot, its road edges, their names and widths, the building type, the rule switches and the floor counts. Each drag, demo load or typed field is one step; the last 100 are kept. The view is not undone: the selected design, Mark roads, the camera and the switches in the View menu. In a text field the keys work as the field's own.
- **View menu.** View, under the zoom buttons and the compass (top right), opens everything that changes the map:
  - Tilt up and Tilt down (15° a press, from straight down to 60°), Rotate left and Rotate right (30°), 2D (top view, north up), 3D (the opening tilted view) and Back to plot (fits the plot; the site before there is one). They work the same with Photoreal 3D on.
  - Switches for Photoreal 3D, the ordinary and the high-rise envelope, height contours, edge numbers, and shops and places. At first the map shows only the selected design's envelope. Edge numbers also show while Edit road is open.
  - The legend, and the Help button.

  The compass faces north and looks straight down when clicked, and rotates and tilts when dragged.
- **How to move the map.** The Help button in the View menu opens a card with every gesture; Close, a click outside or Escape closes it (Escape then leaves a drawing open). Mouse: drag to pan, scroll to zoom, right-drag or Ctrl+drag to rotate and tilt, double-click to zoom in. Trackpad: pinch or two-finger scroll to zoom; two-finger rotate does nothing, so hold Ctrl and drag. Keyboard, with the map focused: arrows pan, + and − zoom, Shift+← and Shift+→ rotate, Shift+↑ and Shift+↓ tilt. Touch: drag to pan, pinch to zoom, twist two fingers to rotate, drag two fingers up or down to tilt. While drawing, a double-click or double-tap does not zoom: on the last corner it finishes the plot.
- **On a phone.** Below 761 px wide, or under 501 px tall, the panel is a bottom sheet (a panel down the left on a phone held sideways). Folded, it shows the title and Draw plot, Clear plot, Undo and Redo (and the demos before there is a plot); Show details opens the rest, up to 70% of the screen, scrolling inside. While drawing it folds to the count, the area, Undo corner, Finish plot and Cancel, and while marking roads to a line that says so and Done. The zone and the result are at the top of the map: Show opens the numbers and designs, and Mark roads is there while no road is marked. Buttons are at least 44 px, also on a tablet with touch. The View button shows while the sheet is folded; on a screen under 701 px tall, + and − give way to pinch zoom. The map and data attributions stay above the sheet.

## Demo plots

Three plots open with one click, from the landing page or from the tool. Each fills in the plot, its road edges and a building type, and gives a finished result (`src/state/demoPlots.ts`). Road names and widths come from the map data, as for a plot you draw.

| Demo | Type | Plot | Road edges (estimated width) | Max floor area | What it shows |
|---|---|---|---|---|---|
| [Sukhumvit Road](https://plot-envelope.pages.dev/app/?demo=sukhumvit) | Office | Irregular, 8 corners, 2,293.3 m² | Sukhumvit Road, 20.5 m | 18,346.6 m² | A plot east of Soi 22, about 430 m from BTS Phrom Phong, where a high-rise is possible |
| [Narrow soi](https://plot-envelope.pages.dev/app/?demo=soi) | Condo | 5 corners, 1,226.5 m² | Soi Sukhumvit 20, 6 m (the default for its road class) | 9,812.4 m² | A road too narrow for a high-rise (Reg 33 ข้อ 2): design B fails the access check |
| [Corner plot](https://plot-envelope.pages.dev/app/?demo=corner) | Hotel | 4 corners, 1,753.5 m² | Sukhumvit Road, 21 m; Soi Sukhumvit 22, 6 m | 14,028.2 m² | Two roads: the 2x plane is measured to the wider one (Reg 55 ข้อ 46) |

## Method

All of it runs in the browser. There is no server: the site data is static files, and only the base map tiles load from outside. "ข้อ" means clause.

1. **Plot.** You draw a polygon (100 m² to 5 ha, up to 40 corners). It is projected to a flat plane in metres (`src/core/geo/projection.ts`).
2. **Road edges.** You mark each edge that faces a public road. Name and width are filled in from the nearest mapped road within 30 m, preferring roads parallel to the edge. You can edit both (`src/state/nearestRoad.ts`).
3. **Setbacks.** Each edge gets its own distance. Edges that do not face a road (sides and rear) need 2 m for a building up to 9 m high and 3 m above that. A high-rise needs at least 6 m from every edge. Road edges follow Reg 55 ข้อ 41: for a road under 10 m wide, 6 m from the road's centreline; for 10 to 20 m, a tenth of the road width from the plot edge; for over 20 m, 2 m from the plot edge (`src/core/envelope.ts`, `src/core/geo/setback.ts`).
4. **Height bands.** The envelope is built in 1 m layers. Each layer is the plot minus the setbacks at that height.
5. **The 2x plane.** Height may not exceed twice the horizontal distance to the far side of the road. The far side is the plot edge moved out by the road width. So upper layers step back. On a corner, the wider road's plane can replace the narrower one's (ข้อ 46).
6. **Two envelopes.** The ordinary one stops at 23 m. The high-rise one exists only if a road at least 10 m wide runs along at least 12 m of the plot. It stops where the plane closes it, or at 300 m.
7. **Floor area ratio (FAR) and open space.** FAR is the total floor area divided by the plot area. It is capped at 8, so floor area is at most 8 times the plot. Open space (the plot minus the footprint) must meet both the plan's 4% of floor area and the national minimum for the building class.
8. **Designs** (`src/core/designs.ts`). A is low-rise, under 23 m and kept under 10,000 m². B uses the high-rise envelope. If the plot does not qualify for high-rise access, B is still drawn and fails the access check. If a size limit binds first, B can come out low-rise. On a plot about 12 m wide or less B has no floors, because a high-rise stays 6 m from every edge. The tool adds floors until a limit stops it, and shrinks the footprint until the open space passes. You can change the floor count; floors above the envelope are kept so that the checks fail visibly. Designs are massing only: the outer volume of the building, floor by floor.
9. **Checklist** (`src/core/checklist.ts`). Each design's floor plates are measured again against the plot edges and the 2x plane, with distance code separate from the envelope builder. The required distances come from the same rule functions as the envelope. A floor that breaks a limit shows as a failed check.
10. **Live update.** `src/core/compute.ts` is a pure function of the inputs. It reruns once per screen frame as you edit (`src/state/store.ts`). On a slow plot the designs update when you let go of a corner. Some rules can be switched off, under Rules and allowed space, to show what each one changes.

Design assumptions, not rules: floor-to-floor 2.8 m (condo), 3.2 m (hotel), 3.8 m (office); condo units of 35 m² at 70% net to gross; hotel rooms of 30 m² at 60%.

## Sources

### Map and site data

| Data | Source | Release | Licence and attribution |
|---|---|---|---|
| Buildings (with Google Open Buildings and Microsoft ML Buildings footprints) | Overture Maps `building` | 2026-12-16.0 | ODbL 1.0. © OpenStreetMap contributors, © Overture Maps Foundation |
| Roads | Overture Maps `segment` | 2026-12-16.0 | Same |
| BTS and MRT stations | Overture Maps `infrastructure` | 2026-12-16.0 | Same |
| Zone ย.10-7 boundary | Traced by hand from the plan's annex text over Overture roads and a park polygon | 2026-12-16.0 | Same. Not an official boundary |
| Base map (live) | [OpenFreeMap](https://openfreemap.org), Liberty style, OpenStreetMap data | Current at load time | OpenFreeMap © OpenMapTiles, data from OpenStreetMap |

Details and counts are in [`public/data/README.md`](public/data/README.md).

### Fonts

Inter, IBM Plex Mono and Archivo Black, under the SIL Open Font License 1.1 ([`public/third-party-licenses.txt`](public/third-party-licenses.txt)).

### Rules

The values come from `src/core/rules/data.ts`. The tool shows the document and clause for each rule. The documents:

- **Plan**: [Bangkok Comprehensive Plan B.E. 2556 (2013)](https://download.asa.or.th/03media/04law/cpa/mr56-bma-full.pdf)
- **Reg 55**: [Ministerial Regulation No. 55 (B.E. 2543), Building Control Act](https://data.yotathai.org/legacy/uploads/2/8/0/3/28039899/กฎกระทรวงฉบับที่_55_พรบ.ควบคุมอาคาร_update.pdf)
- **Reg 33**: [Ministerial Regulation No. 33 (B.E. 2535), Building Control Act, as amended](https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf)

"Shown only" means the tool displays the item but does not check it. "Interpretation" marks a reading the tool chose where another is possible.

| Rule | Value | Document | Clause |
|---|---|---|---|
| Use allowed in zone ย.10 | Condo, hotel, office permitted (size limits below) | Plan | ข้อ 17, prohibited uses (1)-(29) |
| Hotel over 80 rooms | Allowed only on a road of 12 m or more with 12 m frontage, or within 500 m of a transit platform | Plan | ข้อ 17 (8), ข้อ 36 (2), ข้อ 37 |
| Office over 10,000 m² | Same exception. Interpretation: total floor area stands in for business operating area | Plan | ข้อ 17 (10), ข้อ 36 (2), ข้อ 37 |
| Floor area ratio | 8 : 1 maximum | Plan | ข้อ 17, last paragraph (1) |
| Open space ratio | 4% of total floor area, minimum | Plan | ข้อ 17, last paragraph (2) |
| Permeable planting | 50% of open space (set aside, not measured) | Plan | ข้อ 17, last paragraph (2) |
| FAR bonus | Up to 20%. Shown only | Plan | ข้อ 51-57 |
| Open space, ordinary building | Condo 30%, hotel 30%, office 10% of the largest floor. Interpretation for hotels: the literal reading gives 10% | Reg 55 | ข้อ 33 |
| Open space, high-rise or extra-large | Condo 30%, hotel 30%, office 10% of the plot. Same hotel interpretation | Reg 33 | ข้อ 6 (amended by Reg 50, B.E. 2540) |
| Road setback | By road width, as in Method step 3. Interpretation: the stricter second paragraph applies to all three types, and the plot edge is the road boundary | Reg 55 | ข้อ 41 |
| Height vs far road boundary | 2 × horizontal distance | Reg 55 | ข้อ 44 |
| Corner of two roads of unequal width | Plane from the wider road; at most 60 m along the narrower. Interpretation: frontage stands in for building length | Reg 55 | ข้อ 46 |
| Side setback, walls with openings | 2 m up to 9 m high, 3 m under 23 m. Assumption: every side wall has openings | Reg 55 | ข้อ 50 (1)-(2) |
| High-rise definition | 23 m or more, ground to roof deck | Reg 33 | ข้อ 1 |
| Extra-large definition | 10,000 m² or more, in total or on one floor | Reg 33 | ข้อ 1 |
| Road access, high-rise or extra-large | Road of 10 m or more, 12 m frontage; 18 m road over 30,000 m² | Reg 33 | ข้อ 2 (amended by Reg 50, B.E. 2540) |
| Fire-truck way | 6 m. Interpretation: met by the 6 m setback strip | Reg 33 | ข้อ 3 (amended by Reg 50, B.E. 2540) |
| High-rise setback | 6 m from other land and the public road | Reg 33 | ข้อ 4 (amended by Reg 50, B.E. 2540) |
| National FAR cap for high-rise | 10 : 1 maximum | Reg 33 | ข้อ 5 (amended by Reg 50, B.E. 2540) |
| Floor-to-floor height | Condo 2.8 m, hotel 3.2 m, office 3.8 m | This tool's assumption | Not a legal rule |
| Parking | 1 per unit of 60 m² or more; 1 per 120 m² in large buildings. Shown only | Ministerial Regulation No. 7 (B.E. 2517) and a Bangkok Metropolitan Administration (BMA) ordinance, via a journal table (secondary) | Not confirmed |
| Environmental impact assessment (EIA) | No value. Shown only | Notification of the Office of Natural Resources and Environmental Policy and Planning (ONEP), draft text (secondary) | Item 27, not confirmed |
| Airport and Rattanakosin height limits | Not checked. Shown only | Height-control regulations (secondary) | Not checked |

## Known limits

Scope and data

- Only zone ย.10-7 and the 2013 plan. The fourth revision of the Bangkok plan is pending.
- The zone boundary is hand-traced from the annex text. Parcels of other zones inside it are not excluded, and one "200 m from Sukhumvit" line in the text is not applied.
- Building heights are mostly guesses: 0.9% mapped heights, 5.0% from floor counts, 94.1% a default of 9 m. Estimated ones are drawn lighter.
- Road widths are estimates, not surveyed rights-of-way. Check the width of every road you mark.
- Widths of two-carriageway roads are measured from map lines and leave out pavements and verges.
- The tool cannot tell whether a road is public; you decide which edges to mark.
- MRT stations have no platform outline in the data, so their distance is measured to the station point. BTS distances use the platform.
- The base map loads from OpenFreeMap. If that service is down, the map background is missing.
- The Photoreal 3D view needs your own Google key (see Setup) and follows Google's Map Tiles API terms: while it is on, the OpenFreeMap base map and the context buildings are hidden, and the words "Google Maps" (in place of Google's logo) and Google's data attributions show in full along the foot of the map. If no tile has drawn after 20 seconds, the view turns itself off and the standard map comes back. Google bills per root tileset request (one each time the view is turned on). Google's tiles are Draco-compressed. The Draco decoder (Google's, Apache-2.0, version 1.5.5, the build that @loaders.gl/draco 4.5.5 ships) and loaders.gl's decoder worker (MIT) are served from this site, with their licences in [`public/third-party-licenses.txt`](public/third-party-licenses.txt): the view fetches nothing from any host but this site and Google's tile host.
- In the Photoreal 3D view our layers (plot, envelopes, massing, lines and labels) are drawn on top of Google's 3D tiles without depth: a real building in front of the plot does not hide it, and in a tilted view raised structures such as the BTS viaduct appear offset from our flat lines, which lie at ground level. The envelopes take deeper colours there, to stand out from the imagery.

Rules not modelled or simplified

- The plot edge is taken as the road boundary. Road-widening lines and planned road widths are ignored.
- The hotel and office exception checks only the road along the plot. It does not check that this road connects to other roads of the required width (plan ข้อ 36).
- Each road edge is taken to face a straight road along its own line. Short jogs and slightly tilted frontages give a smaller envelope than the real road would (conservative).
- A plot between two roads (Reg 55 ข้อ 45) is not modelled.
- High-rise access does not check that the road runs on to another wide road, or that the plot stays 12 m wide up to the building (Reg 33 ข้อ 2).
- Solid side walls, which may stand closer, are not an option.
- Height is measured to the roof deck. Parapets and rooftop plant are ignored.
- The FAR bonus, EIA approval, parking, land titles and airport or Rattanakosin height limits are not checked.
- Floor area includes any parking, with no deductions.

Designs and app

- Designs are massing only: no unit layouts, cores, structure or parking.
- Design floors can poke out of the translucent 1 m envelope layers by up to about 0.8 m.
- Where a size limit binds, design B can come out low-rise.
- High-rise envelopes stop at 300 m.
- A warning appears if a geometry check fails; moving a corner slightly usually clears it.
- Plots are limited to 100 m² to 5 ha and 40 corners.
- No saving or export.
- Built for laptop browsers, not phones. Tested in Chromium only; it needs WebGL.
- Right-clicking while dragging a corner, then releasing over a panel, leaves the corner stuck to the pointer until you click the map.
- Once 3 corners are placed, a click within 10 px of the first corner closes the plot (a finger tap within 22 px), and one within 10 px of the last corner finishes it, as a double-click does. So a new corner cannot go that near either of them: zoom in for a very short edge.
- The undo history lasts until the page is reloaded.
