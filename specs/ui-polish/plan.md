# Plan: UI polish and landing page

> One left panel in a clear order, a quiet map, and a landing page that opens a finished result in one click. Live by 19:00 IST on 2026-12-23.

**Progress:** 9/9 slices complete · **Status:** live · **Part:** single

> **Status markers:** [] idle · [wip] in progress · [x] complete · [f] failed.

> **Build this plan:** `/build-plan specs/ui-polish/plan.md`, after the approvals in section 8.

## TL;DR

Today a loaded demo shows 37 controls and a 2,034-word sidebar. This plan cuts that to at most 20 controls and 120 words by moving detail one click away, not by removing it. The tool moves to `/app/`, and a static landing page takes `/`. No number, rule or file in `src/core/` or `public/data/` changes.

**What you get**

- After a plot closes: the plot, one design, that design's envelope and one short result.
- A landing page with one action, "Open the tool", and three demo cards that open a finished result.
- The current live version kept ready as a rollback.

**Not in scope**

- Any computed number, rule text, site data or new npm package.
- Photoreal 3D changes, beyond moving its switch into the View menu.
- Thai translation, accounts, address search.

## 1. The 5 worst UX problems

Measured on 2026-12-23 at commit 747cf97 with `specs/ui-polish/measure.mjs`. Raw data: `shots/before/metrics.json`. Control counts leave out the 3 attribution links; with them the counts are 40 in view and 54 in total.

| # | Problem | Evidence |
|---|---|---|
| U1 | **A wall of small text.** Every rule, reason, clause and check is open at once. | Sukhumvit demo at 1440x900: 2,034 sidebar words, 7,189 px of content in an 876 px panel (8.2 screens). The first design card starts 1,141 px down and the rules 3,728 px down. 10 font sizes, 4 of them under 12 px. 6 colour pairs under 4.5:1, among them the green "Inside zone" banner (4.37:1). |
| U2 | **No clear first or next action.** Draw, Clear, Undo and Redo are four equal blue buttons. | 37 controls in view, 51 in total. 19 in view before there is a plot. |
| U3 | **The map hides the answer.** Both envelopes, contour rings, handles, edge numbers and shop icons draw together. | `shots/before/demo-sukhumvit-1440.png`: design A is selected, but the tallest thing on the plot is the stack of violet rings for design B's envelope. 16 handles and 8 edge numbers sit on one 8-corner plot. |
| U4 | **The result is scattered, and panels cover the map.** Max floor area shows twice (card and sidebar). Zone shows twice (banner and Site). | Panels cover 34% of the screen at 1440x900, 41% at 1280x720 and 62% at 768x1024 (`shots/before/demo-sukhumvit-768.png`). |
| U5 | **A dead end after drawing.** With no road marked, design B fails a check. The tool says "no road" in three places, and the control that fixes it, Mark roads, looks like a mode switch. | `shots/before/editing-drag-1440.png`: "B · Not a high-rise (under 23 m), 1 check fails", with two notes in the results card and one under Road edges. |

![Sukhumvit demo today, 1440x900](shots/before/demo-sukhumvit-1440.png)

![Phone today, 390x844](shots/before/demo-sukhumvit-390.png)

## 2. Wireframes

`[ ]` is a control, `>` opens detail in place.

### Tool: empty

```
+------------------------------+                                   [+][-][compass]
| Bangkok buildable envelope   |                                   [View]
| What can you build on this   |
| plot?                        |            3D map of the site
| [ Draw plot ]   (primary)    |
| Or open a demo plot          |
| [Sukhumvit Road] [Narrow soi]|
| [Corner plot]                |
| Covers zone ย.10-7 only.     |
| Concept tool, not a permit   |
| check.                       |                       attribution (always shown)
+------------------------------+
```

### Tool: drawing

```
+------------------------------+
| New plot: 3 corners placed   |        handles and preview line show
| Click the next corner. To    |        shop icons stay off
| close, click the first one.  |
| [ Finish plot ]  (primary)   |        a refused click says why, here
| [Undo corner] [Cancel]       |
+------------------------------+
```

### Tool: result (the default after a plot closes). 18 controls, about 95 words

```
+----------------------------------+                              [+][-][compass]
| [Bangkok buildable envelope]     |  <- link to the landing page [View]
| Zone ย.10-7 · Asok / Phrom Phong |
|                                  |
| 1 Plot                           |     plot outline
| 2,293.3 m² · 8 corners           |     selected design (orange)
| Inside zone ย.10-7               |     that design's envelope only
| [Draw plot] [Undo] [Redo] [More] |     road edge with its name
|                                  |
| 2 Road and building type         |     hidden until needed:
| Sukhumvit Road · 20.5 m, est.    |     handles, edge numbers, contour
| [Edit road]                      |     rings, second envelope, shops
| ( Condo | Hotel | Office )       |
|                                  |
| 3 Result                         |
| Max floor area   18,346.6 m²     |  <- largest type on the panel
| [A · Low-rise    5 fl · 19 m ]   |
|   8,969.6 m²  [All checks pass >]|
| [B · High-rise  14 fl · 53.2 m]  |
|   17,928.8 m² [All checks pass >]|
| [Rules and allowed space >]      |
| Concept tool, not a permit check |                    attribution (always shown)
+----------------------------------+
```

Alert slots, always outside a closed section: data-load failure above step 1. Out of zone or partly out of zone in step 1. Missing road width and "Mark the road this plot faces" (with a **Mark roads** button) in step 2. "Preview: 2 rules off", with a button that turns them back on, and geometry warnings in step 3.

### Tool: details open

```
| [A · Low-rise    5 fl · 19 m ]   |     [View] open:
|   8,969.6 m²  [All checks pass v]|     +---------------------------+
|   Floors [-] 5 [+]               |     | Tilt, rotate, 2D, 3D,     |
|   FAR, footprint, open space     |     | Back to plot              |
|   Pass  FAR 3.91 : 1 <= 8 : 1    |     | [ ] Photoreal 3D          |
|   Pass  Road setback ...         |     | [ ] Ordinary envelope     |
|   Not checked by the tool (9)    |     | [ ] High-rise envelope    |
|   Floor table                    |     | [ ] Height contours       |
| [Rules and allowed space v]      |     | [ ] Edge numbers  [ ] Shops|
|   Ordinary up to 23 m, reason    |     | Legend                    |
|   High-rise up to 138 m, reason  |     | [How to move the map]     |
|   Each rule: name, value, clause |     +---------------------------+
```

The panel scrolls inside itself when a section is open. Sections open independently, so two can be compared.

### Tool: phone (390x844)

```
+--------------------------+
| Inside zone  [Result: 18,346.6 m² max floor area  Show]   [+][-]
|                                                           [View]
|        map: plot, selected design, its envelope
|  attribution
+--- Show details ---------+
| Bangkok buildable envelope
| [Draw plot] [Clear plot] [Undo] [Redo]
+--------------------------+
```

The S12 bottom sheet stays. Only its contents, type and colours change, and the View menu replaces the 8 view buttons and the Legend button.

### Landing page at `/`

```
Bangkok buildable envelope
--------------------------------------------------------------------------
See what you can build                 [ real capture: Sukhumvit demo,
on a Bangkok plot.                       design B in its envelope,
                                         map attribution in the frame ]
Draw a plot in Asok or Phrom Phong,
mark the road it faces, and pick
condo, hotel or office.
[ Open the tool ]
Covers one zone, ย.10-7. A concept tool, not a permit check.
--------------------------------------------------------------------------
Open a demo plot
[capture] Sukhumvit Road   [capture] Narrow soi    [capture] Corner plot
          Office                      Condo                   Hotel
--------------------------------------------------------------------------
How it works
1 Draw the plot        100 m² to 5 ha, up to 40 corners
2 Mark the road        name and width fill in from map data, both editable
3 Read the result      two concept designs, each with a pass/fail checklist
--------------------------------------------------------------------------
What it checks         FAR 8 : 1, open space, road and side setbacks, height
                       against road width, high-rise access. Clause for each.
What it does not       Zone boundary is hand-traced. Road widths are estimates.
                       94.1% of building heights are a 9 m default. No permit,
                       parking, EIA or land title check.
[ Open the tool ]
Sources and licences · Source code
```

Layout type: hero plus sections, because a capture explains the product. No testimonials, logos or FAQ: there is no proof to quote, and the limits section answers the main objections. The page is indexable, with a title, description and `og:image`.

## 3. Every panel and control

| Today | Decision | Where it goes |
|---|---|---|
| Title and subtitle | Keep | Panel header. The title links to `/`. |
| Photoreal 3D checkbox | Behind a click | View menu |
| Draw plot | Keep | Step 1. Primary button only before there is a plot. |
| Undo, Redo | Keep | Step 1, quiet style |
| Clear plot | Behind a click (desktop), keep (phone) | "More" in step 1 |
| 3 demo buttons | Keep when empty, then behind a click | "More" in step 1 |
| Plot hint text | Merge | One line per state |
| Area, corners | Merge | One line in step 1 |
| Thai units | Behind a click | "More" in step 1 |
| Condo, Hotel, Office | Keep | Step 2 |
| Edit corners / Mark roads | Behind a click | "Edit road" in step 2 |
| Edge number chips | Behind a click | "Edit road" |
| Road name and width fields, source text | Behind a click | "Edit road". The default line shows name, width and "est." |
| Site: zone | Merge with the banner | Step 1 |
| Site: station distance | Behind a click | Rules and allowed space |
| Zone banner on the map | Merge on desktop, keep on phone | Step 1 |
| Envelope: max floor area (second copy) | Remove | Shown once, in step 3 |
| Envelope: two rows with reasons | Behind a click | Rules and allowed space |
| Two "Show the envelope" switches | Behind a click | View menu |
| Envelope warnings list | Keep | Alert slots, never in a closed section |
| Results card | Merge | Step 3 on desktop. The strip stays on phone. |
| Design cards (second copy of A and B) | Merge | Each design's details in step 3 |
| Floor stepper, areas, floor table, checklist | Behind a click | Each design's details |
| 23 rule entries and 5 "Preview without" switches | Behind a click | Rules and allowed space |
| Legend | Behind a click | View menu |
| Zoom in, zoom out, compass | Keep | Top right |
| Tilt x2, rotate x2, 2D, 3D, Back to plot | Behind a click | View menu |
| Help | Behind a click | View menu |
| Contour rings, edge numbers, shop icons | Behind a click | View menu switches, off by default |
| Corner and midpoint handles | Show when needed | Pointer on or within 24 px of the plot, a tap on the plot, while dragging, while drawing |
| Map attribution | Keep | Always visible, 12 px |

## 4. Slices

Each slice has one builder agent and one separate validator agent. A box is a ceiling, not an estimate: the next slice starts as soon as the one before it passes. One full browser run takes 3 minutes, so most of a box is room for fixes.

| # | Tier | Slice | Box | Blocked by | Status |
|---|---|---|---|---|---|
| 0 | Must | Foundation: two entries, demo links, tokens, fonts, rollback copy | 10 min | none | [x] |
| 1 | Must | One left panel: plot, road and type, result | 40 min | 0 | [x] |
| 2 | Must | Quiet map | 30 min | 0 | [x] |
| 3 | Must | Landing page | 35 min | 0 | [x] |
| 4 | Must | Test migration and acceptance spec | 40 min | 0 | [x] |
| 5 | Must | Merge, real captures, first deploy | 45 min | 1, 2, 3, 4 | [x] |
| 6 | Should | Drawing state polish | 30 min | 5 | [x] |
| 7 | Should | Phone and tablet polish | 30 min | 5 | [x] |
| 8 | Should | Marking a road: hover, labels, next step | 30 min | 5 | [x] |

**Parallel groups:** 1, 2, 3 and 4 run together. 6, 7 and 8 run together. The file lists below do not overlap within a group.

```mermaid
flowchart LR
  S0[0 Foundation] --> S1[1 Panel] & S2[2 Quiet map] & S3[3 Landing] & S4[4 Tests]
  S1 & S2 & S3 & S4 --> S5[5 Merge and deploy]
  S5 --> S6[6 Drawing] & S7[7 Phone] & S8[8 Roads]
  S6 & S7 & S8 --> F[Final deploy]
```

### Slice 0: foundation (10 min)

- **Files:** `index.html`, `app/index.html` (new), `vite.config.ts`, `src/App.tsx` (demo link only), `src/map/siteLayers.ts` and `src/map/plotDraw.ts` (the empty functions of slice 2), `src/styles/tokens.css` (new), `public/fonts/` (new), `public/third-party-licenses.txt`, `e2e/helpers.ts` (new), the `goto` line in each spec. A rollback copy of `dist/` goes outside the repo.
- **Build:**
  1. Branch `ui-polish` from `main`. Commit `specs/ui-polish/` and `DECISIONS.md` first, because worktrees hold only committed files. Copy `dist/` to `../plot-envelope-rollback-747cf97/` and check it holds `index-B50fqi5y.js`, the bundle that is live now.
  2. Move the current `index.html` to `app/index.html`. Set `build.rolldownOptions.input` to both files (`rollupOptions` is deprecated in the installed Vite 8.4.5).
  3. Put a plain but complete landing page at `index.html`: headline, one button, three demo links. `/` then works from the first merge.
  4. `/app/?demo=<id>` calls the existing `loadDemo` once, when the map is ready **and** the site data has loaded or failed. An unknown id is ignored.
  5. Copy `inter-400`, `inter-600` and `ibm-plex-mono-500` from `~/Dragon-hearted/public/fonts/`. Download the Archivo Black latin file from Google Fonts. Add the four OFL notices.
  6. `e2e/helpers.ts` exports `TOOL = '/app/'` and `openSection(page, id)`.
- **Accept:**
  - [x] `npm run build` writes `dist/index.html` and `dist/app/index.html`, and the landing HTML references no script
  - [x] `/app/?demo=sukhumvit` reaches the same numbers as the demo button (18,346.6 m² max floor area)
  - [x] The full suite passes on `/app/` before any UI change
- **Check:** `npm run build && npx playwright test`

### Slice 1: one left panel (40 min)

- **Files:** `src/App.tsx`, `src/ui/*`, `src/index.css` split into `src/styles/panel.css`, `map.css` and `phone.css`.
- **Build:** the result wireframe. New `src/ui/Disclosure.tsx`: a button with `aria-expanded` and a region that uses the `hidden` attribute. Contents stay mounted, so typed drafts survive and tests can still read values. New `src/ui/ViewMenu.tsx`. `ResultsCard` renders inside the panel on desktop and in the phone strip on compact screens.
- **Keep:** every existing `data-testid`, accessible name and result string. `window.__site`, shortcuts and undo steps stay as they are.
- **Section ids for tests:** `open-more`, `open-road`, `open-design-A`, `open-design-B`, `open-rules`, `open-view`.
- **Accept:**
  - [x] Each of the 3 demos at 1440x900, nothing opened: at most 20 controls in view and at most 120 sidebar words
  - [x] Each of the 3 demos at 1280x720: the panel does not scroll
  - [x] One click opens each of: rules, design A's checklist, design B's checklist
  - [x] Out of zone, partly out, missing width, rules off, geometry and data-load alerts show with every section closed
  - [x] At most 5 font sizes, none under 12 px, every text pair at least 4.5:1
- **Check:** `npm run typecheck && npm test && node specs/ui-polish/measure.mjs specs/ui-polish/shots/after`

### Slice 2: quiet map (30 min)

- **Files:** `src/map/*`, `e2e/envelope-edges.spec.ts`.
- **Build:** these functions, which slice 1 calls from `App.tsx`. Slice 0 adds them as empty functions so both sides compile.

```ts
// SiteLayers
setEnvelopeVisible(kind, visible)   // exists; App now passes the selected design's envelope by default
setContours(on: boolean): void      // default off; contour rings carry a flag and are filtered out
setEdgeNumbers(on: boolean): void   // default off; a road edge always keeps its name label
setPlaces(on: boolean): void        // default off; base layers poi_r1, poi_r7, poi_r20 (poi_transit stays)
// PlotDraw
setHandles(mode: 'auto' | 'on'): void // 'auto' shows td-point and td-point-marker only when needed
```

- Corners stay draggable even while their handles are hidden, so editing has no new mode and the drag tests keep their steps.
- **Accept:**
  - [x] Design A selected: only the ordinary envelope shows. Design B selected: only its own envelope shows
  - [x] Design B's envelope still reads as a volume with contours off. If it does not, draw one ring every 40 m for the selected envelope only
  - [x] Handles appear within 24 px of the plot and on tap, and a corner drag gives the same plot as before
  - [x] The massing hue assertions pass unchanged
- **Check:** `npm test && npx playwright test envelope-edges s1`

### Slice 3: landing page (35 min)

- **Files:** `index.html`, `src/landing/landing.css` (new), `public/landing/` (new), `e2e/landing.spec.ts` (new), `README.md`.
- **Build:** the landing wireframe as static HTML and CSS, no script. It uses placeholder captures until slice 5. Add a "Demo plots" section to `README.md` from `src/state/demoPlots.ts`, so that every line on the page traces to the README. Update the README links to `/app/`.
- **Accept:**
  - [x] One click on a demo card ends at a finished result
  - [x] Under 500 KB transferred. Budget: fonts 100 KB, hero 160 KB, each card 45 KB
  - [x] No script, no request to any other host, no MapLibre or deck.gl file
  - [x] No sideways scroll or overlap at 390, 768, 1280 and 1440 px. Every link has visible focus
  - [x] Each sentence is listed next to its README line in the slice report
- **Check:** `npm run build && npx vite preview --port 4173`, then `BASE_URL=http://localhost:4173 npx playwright test landing`

### Slice 4: test migration and acceptance spec (40 min)

- **Files:** `e2e/s1`, `s5`, `s6`, `s11`, `s12`, `break`, `break-perf`, `break-webgl`, `photoreal` and `smoke` specs, `e2e/helpers.ts`, `e2e/ui-polish.spec.ts` (new).
- **Build:** add `openSection` calls where a control moved. Write `ui-polish.spec.ts` from the acceptance lists of slices 1 and 2, with the counting code of `measure.mjs`. It is written against the ids above, so it starts before slice 1 is done.
- **Rule:** no assertion about a number or a behaviour is weakened or deleted. The 5 layout assertions in approval A4 get the listed replacements. The slice report lists every changed assertion, before and after.
- **Accept:**
  - [x] The diff of `expect(` lines holds only the A4 changes and added lines, plus three more replacements (see Amendments, 19:01)
  - [x] Reduced motion, keyboard focus and contrast each have a test
- **Check:** `npx playwright test` after the merge in slice 5

### Slice 5: merge, captures, first deploy (45 min)

- **Files:** `public/landing/*.webp`, `DECISIONS.md`, `specs/ui-polish/shots/after/`.
- **Build:** merge 2, 4, 3, then 1. Run everything. Capture the 3 demos from the finished tool on the standard map with the attribution in the frame, and convert them with the installed `cwebp`. Scan for the access key, push, deploy, test live.
- **Accept:**
  - [x] Unit tests, build and the full browser suite pass locally
  - [x] `git check-ignore .secrets/access-key` passes, and the key is in no commit and not in `dist/`
  - [x] The live URL passes smoke, landing and ui-polish by 17:45, then the rest of the live suite
  - [x] Before and after captures exist for the same demo at the same size
- **Check:** `BASE_URL=https://plot-envelope.pages.dev npx playwright test smoke landing ui-polish`

### Slices 6 to 8: should ship (30 min each)

| Slice | Files | Accept |
|---|---|---|
| 6 Drawing | `src/ui/PlotPanel.tsx`, `src/map/plotDraw.ts`, `src/styles/map.css` | [x] While drawing, the panel holds only the count, one hint, the refusal reason and 3 buttons. [x] Live area shows from the third corner. [x] All s11 tests pass. |
| 7 Phone | `src/ui/layout.ts`, `src/ui/ResultsCard.tsx`, `src/styles/phone.css` | [x] The strip shows floors, height and pass or fail. [x] Targets at least 44 px. [x] No overlap at 390, 768 and 844x390. |
| 8 Roads | `src/ui/RoadEdgesPanel.tsx`, `src/map/MapView.tsx`, `src/map/siteLayers.ts` | [x] After a hand-drawn plot, "Mark roads" is the primary button. [x] The edge under the pointer highlights. [x] Marking one road leaves the mode on for a second. |

### Stretch, ranked by value to a developer

None starts before slices 6 to 8 are done. At today's schedule none is expected to ship.

| Rank | Idea | Why this rank |
|---|---|---|
| P1 | Share link: plot, roads and type in the address | A client can open the same result. The tool has no saving today. |
| P2 | One-page print view of a result | The thing a developer sends to an architect |
| P3 | A and B side by side | Makes the choice between the designs direct |
| P4 | A short camera move when a result appears, off with reduced motion | Polish only |
| P5 | Thai interface labels | Wider audience, but needs a reviewer who reads Thai |
| P6 | Address search | Needs an outside geocoding service |

## 5. Schedule (IST, 2026-12-23)

| Time | Work |
|---|---|
| 15:36 to 16:00 | This plan |
| by 16:10 | Your approval. Each 10 minutes of delay removes one should-ship slice: 8, then 7, then 6 |
| 16:10 to 16:20 | Slice 0 |
| 16:20 to 17:00 | Slices 1, 2, 3 and 4 in parallel |
| 17:00 to 17:30 | Slice 5: merge, full suite, fixes, captures |
| 17:30 to 17:45 | Push, deploy 1, live smoke, landing and ui-polish tests. **Must-ship tier live** |
| 17:45 to 18:20 | Slices 6, 7 and 8 in parallel. The rest of the live suite runs on deploy 1 |
| **18:20** | **Feature freeze.** Unmerged work is dropped |
| 18:20 to 18:35 | Merge, unit tests, build, full browser suite |
| 18:35 to 18:50 | Deploy 2, full live suite, after captures, `DECISIONS.md` |
| 18:50 to 19:00 | Buffer, or rollback |

**Baseline, run today at 15:42 on this machine:** 119 browser tests, 118 passed, 1 skipped (it needs real Google tiles), 3.0 minutes.

**Cut order when a box overruns:** stretch, 8, 7, 6, then the "What it checks" landing section, then the shop-icon switch. Tests are never cut. If slice 1 is not green by 17:30, deploy 1 ships slices 0, 2 and 3 with the current panel, and slice 1 moves to deploy 2.

**Assignment deadline:** 2026-12-24 01:44 IST (`DECISIONS.md`, 15:22 entry), so 19:00 leaves 6 h 44 min for the write-up.

## 6. Rollback

The live version is commit 747cf97, Cloudflare deployment `6a9afa65-036d-4230-ba6f-d87b461ed3b6`, also at https://6a9afa65.plot-envelope.pages.dev.

1. Slice 0 saves the current `dist/` outside the repo. It is the live build: both use `index-B50fqi5y.js`.
2. Roll back with one command, about a minute:
   `npx wrangler pages deploy ../plot-envelope-rollback-747cf97 --project-name plot-envelope --branch main --force`
   The Cloudflare dashboard offers the same: Deployments, 6a9afa65, Rollback.
3. Confirm with `curl -s https://plot-envelope.pages.dev/ | grep index-B50fqi5y.js`.
4. **Trigger:** a live smoke, landing or ui-polish test fails twice in a row and has no fix within 10 minutes. After 18:50, any failure triggers it.

After deploy 1 passes, its `dist/` becomes the rollback copy for deploy 2.

## 7. Rules for the builders

Builders in a worktree do not have the design skills. These are the rules that matter from them.

**Tokens** (from `~/Dragon-hearted/src/styles/tokens.css`; status colours added here, contrast measured on white and on the canvas)

```css
--canvas: #F4F6F8;  --ink: #111318;  --rule: #C7CCD6;  --surface: #FFFFFF;
--primary: #0B5FFF;            /* 5.13 and 4.73 : 1. The only interface accent */
--muted: #565D6B;              /* 6.62 and 6.11 */
--pass: #1B7A36;               /* 5.41 and 4.99 */
--fail: #C81E1E;               /* 5.74 and 5.30 */
--warn: #8A4B00;               /* 6.80 and 6.28 */
--space: 4 8 12 16 24 32 48 64 px;   --radius: 2 6 12 px;
--text: 12 14 16 20 28 px;           /* the tool's only five sizes */
```

- **Fonts:** Inter 400 and 600, IBM Plex Mono 500 for numbers, Archivo Black for the landing headline only. Never Neue Machina. End each stack with `"Noto Sans Thai", "Leelawadee UI", Thonburi, system-ui, sans-serif`. The copied files are latin subsets with m² but without ≥, so Thai and ≥ come from the fallback. Check ย.10-7, m² and ≥ in a capture.
- **Density:** one focal point per state. In the result state it is the max floor area. Show a value once. Hide only secondary detail, never an alert or the main action.
- **Choices:** one primary (filled blue) button per state. Everything else is quiet. Group before you hide.
- **Layout:** the gap between groups is at least twice the gap inside one. Use space before lines, and lines before boxes. Every closed section shows a visible cue that it opens. Let text wrap. No fixed widths on labels.
- **Type:** headings descend in size. Line height 1.1 for headings, at least 1.4 for text that wraps to 3 lines. Tabular figures on every changing number. Inputs 16 px on phones.
- **Words:** start buttons with a verb. An alert says what happened and what to do next. No jargon in the default view: "Max floor area", not "GFA".
- **No generic decoration:** no gradients, glows, glass, icon tiles, pill labels above headings, or cards inside cards. If removing an element loses no meaning, remove it. No invented numbers, logos or quotes.
- **States:** hover, active, focus, disabled, loading and error for each control. Focus is a 2 px blue outline with a 2 px offset. Motion is at most 150 ms and off under reduced motion.
- **Map colours** stay in `src/map/colours.ts`. Strong colour belongs to the plot, envelope and design.
- **Review before hand-over:** compare captures with the wireframes at 390, 768, 1280 and 1440 px, tab through every control, and test the empty, drawing, error and loading states.
- **Never:** edit `src/core/` or `public/data/`, commit `.claude/skills/`, touch `scripts/data/explore*.py`, add a package, or request real Google tiles.

## 8. Approvals

**The user approved the plan and A1 to A5 on 2026-12-23 at 15:49 IST.**

| # | Approval |
|---|---|
| A1 | Build this plan with parallel builder and validator agents in git worktrees |
| A2 | Push `ui-polish` to the public GitHub repo, merge it into `main` and push `main` |
| A3 | Deploy to https://plot-envelope.pages.dev up to twice (about 17:35 and 18:35), and roll back without asking if the trigger in section 6 is met |
| A4 | Replace 5 layout assertions whose subject this redesign removes (table below) |
| A5 | Download Archivo Black from Google Fonts and commit the four OFL font files |

| A4: assertion today | Replacement |
|---|---|
| `s12` 1280x720: the legend stays open on a desktop | One click on View shows all 10 legend entries |
| `s12` 768x1024: the results card sits right of the sidebar and left of the map controls | The panel holds the result and overlaps no map control |
| `s12` tablets: the zone banner is clear of the sidebar and the results card | The zone line is fully visible in the panel with every section closed |
| `s12` 1280x501: the open legend covers no map control | The open View menu covers no zoom or compass button |
| `break`: the legend is on screen at start | The same 10 entries after one click. The attribution half is unchanged |

## 9. Risks and decisions

| # | Risk | Answer |
|---|---|---|
| R1 | **Slice 1 moves controls that most of the 119 browser tests use.** The merge at 17:00 can turn into an hour of test repair. | Ids, names and strings stay. Contents stay mounted. Slice 4 migrates tests in parallel against fixed section ids. The 17:30 fallback ships without slice 1. |
| R2 | Design B's envelope looks like a faint haze without contour rings. | A 40 m ring fallback is ready in slice 2. |
| R3 | Hidden handles make editing hard to find. | A line in step 1 says "Drag a corner to reshape", and handles appear near the plot. |
| R4 | A demo link runs before the road data arrives, so widths are missing. | Slice 0 waits for both, and tests it with slow data. |

| # | Decision | Why |
|---|---|---|
| D1 | One left panel holds plot, road and type, and result (your answer, 15:40) | Clearest order and the most open map |
| D2 | Handles show near the plot, with no edit mode | One click fewer, and dragging works as it does now |
| D3 | Design A stays the default | It is today's behaviour, and tests assert it |
| D4 | Photoreal 3D moves into the View menu | It is optional, metered and not needed for a result |
| D5 | The landing page is static HTML with no script | Smallest page, and it cannot load map code |
| D6 | Sections open independently, not one at a time | A reader can compare checklists A and B |

## 10. Final acceptance

- [x] Demo loaded, nothing opened, 1440x900: at most 20 controls in view (attribution links left out) and at most 120 sidebar words. *`ui-polish.spec.ts`, 3 demos*
- [x] The default panel does not scroll at 1280x720. *`ui-polish.spec.ts`, 3 demos*
- [x] At most 5 font sizes in the tool, none under 12 px. *`ui-polish.spec.ts`, every section open*
- [x] Landing page to a finished result in one click on a demo card. *`landing.spec.ts`*
- [x] The landing page transfers under 500 KB and loads no MapLibre or deck.gl code. *`landing.spec.ts` on the built site and on the live URL*
- [x] Text contrast at least 4.5:1, visible keyboard focus, reduced motion respected. *Both specs*
- [x] No overlap or sideways scroll at 390, 768, 1280 and 1440 px. *Both specs*
- [x] Unit tests, build and the full browser suite pass locally, then the browser suite passes on the live URL. *Photoreal tests keep their local fixture, so no real Google tile is requested*
- [x] Before and after captures of the same demo at the same size. *`measure.mjs`, `shots/before` and `shots/after`*

```
npm test
npm run build
npx playwright test
BASE_URL=https://plot-envelope.pages.dev npx playwright test smoke landing ui-polish s1 s5 s6 s11 s12 break envelope-edges
```

## Amendments

- **2026-12-23 18:28 IST, schedule.** The build session was cut off from about 15:57 to 18:25, with only slice 0 built. The candidate approved a new limit: push and deploy the must-ship tier by 20:15 when all tests pass, with the section 6 rollback. The times in section 5 no longer apply. Slices 6, 7 and 8 are cut by the cut order.
- **2026-12-23 20:46 IST, schedule and scope.** The computer was idle from about 19:09 to 20:45. The candidate removed the 20:15 limit and asked for the full scope, so slices 6, 7 and 8 are back, and run while slice 5 ships the must-ship tier.
- **2026-12-23 19:01 IST, tests.** Three layout assertions beyond A4 got replacements of the same intent (`DECISIONS.md`, 19:01 entry).
- **2026-12-23 22:04 IST, final.** All 9 slices are live. Deploy 1 (21:09, main 51f0f92) holds slices 0 to 5. Deploy 2 (21:55, main 9cfd798, Cloudflare fe7412f1) adds slices 6 to 8, and a logo and a favicon that the candidate asked for at 21:17. Changes against the plan: while drawing there is a fourth, quiet button, More; the Help button keeps its name; the plot stays left of the centre of the map; one contour ring every 40 m stays on the selected envelope (the fallback of risk R2).

<details>
<summary>Plan metadata</summary>

- **created:** 2026-12-23, from 15:36 IST
- **commit:** 747cf97 live, 48b8af7 on `main`
- **session:** 96af0a4d-09af-4ee0-8d7b-92f98ea90877
- **back refs:** `specs/bangkok-buildable-envelope/plan.md`, `specs/bangkok-buildable-envelope/CONTEXT.md` (glossary)
- **measuring script:** `specs/ui-polish/measure.mjs`

</details>
