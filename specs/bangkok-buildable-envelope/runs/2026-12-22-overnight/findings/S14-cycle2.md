# S14 cycle 2: self-hosted Draco decoder, independent validation (23 Dec 2026)

Status: complete. **Verdict: PASS** (0 critical, 1 warning).

C1, W1 and W3 from cycle 1 are fixed. Worktree `/Users/devanshurana/.claude-tools/jobs/25ff326f/tmp/wt/draco` (uncommitted).

## Warnings

### V1. One unit test failed once, then passed four times
The first `npm test` gave 1 failed, 270 passed. The next four runs gave 271 passed. I did not capture the failing test's name. Load average was 9 to 14 at the time, so a load timeout is the likely cause (inferred, not shown). The S14 diff touches no unit test; its one `src` change is `src/map/photorealLayer.ts`.

## Checks

| Check | Result | Evidence |
|---|---|---|
| C1: no "1.5.6" | PASS | grep of README.md, public, src, e2e: no match. README says 1.5.5. |
| W1: Apache-2.0 full text | PASS | Licence section equals `node_modules/h3-js/LICENSE`, blank lines ignored. |
| W1: Draco copyright line | PASS | "Copyright 2017 The Draco Authors." matches the one copyright line found in `node_modules/draco3d`. |
| W1: MIT text | PASS | `diff` against `@loaders.gl/schema/LICENSE` is empty; math and geoarrow have the same hash. `@loaders.gl/draco` ships no LICENSE file of its own. |
| W1: build output | PASS | `dist/third-party-licenses.txt` present, `cmp` equal to the source. |
| W1: README link | PASS | `public/third-party-licenses.txt` exists at that relative path. |
| W3: e2e test | PASS | `-g Draco`: 1 passed. Added assertions: demo `sukhumvit` loaded, wheel zoom moves a fixed point by more than 20 px, status `on`, no foreign request. |
| Transitive-dependency comment | PASS | Present in `src/map/photorealLayer.ts`. |
| Manifests | PASS | `package.json` and `package-lock.json` not in `git status`. |
| typecheck, unit tests | PASS with V1 | typecheck clean; 271 of 271 on four of five runs. |

No server is listening on 5451-5499. `.secrets` and `.env*` were not read and `PHOTOREAL_LIVE` was not set.
