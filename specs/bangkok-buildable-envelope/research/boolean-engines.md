# Research digest: polygon boolean engine to replace clipper2-js (2026-12-22, for C2)

Why: clipper2-js 1.2.4 failed S3 validation three times (findings/S3*.md). Its `Union` can hang, and `Difference` returns wrong shapes on some inputs. [C] = read from a primary source (npm registry, GitHub API or README). [U] = inference, not verified. Nothing was installed or benchmarked.

| Package | Version, licence, published | Evidence | Fit |
|---|---|---|---|
| clipper2-ts (countertype) | 3.0.1, BSL-1.0, 2026-12-17, no deps, about 343k weekly downloads [C] | TypeScript port that tracks upstream Clipper2 with the reference tests; 1 open issue (#30, an upstream union bridge bug); 0 issues mention "hang"; 3.0.1 changelog lists engine fixes [C]. https://github.com/countertype/clipper2-ts | First pick. Same algorithm family, maintained; must pass our failing seeds and the 16 ms timing [U] |
| clipper-lib (Clipper 1, JS) | 6.4.2, BSL, 2019-11-08, no deps, about 326k weekly [C] | 7 issues, none about hangs; #13 open "Execute breaks closed shapes" [C]. https://github.com/junmer/clipper-lib | Backup: a different engine generation, old but widely used |
| js-angusj-clipper (Clipper 1, WASM) | 1.3.1, MIT, 2023-02-04 [C] | No hang issue seen; WASM about 2-3x faster than pure JS on large inputs (README) [C] | Backup if speed matters; async load [U] |
| clipper2-wasm | 0.4.0, BSL-1.0, 2026-05-18 [C] | Closed issues on memory leaks [C] | Fallback only; manual memory management [U] |
| polygon-clipping | 0.15.7, MIT, 2023-12-18 [C] | Open: #153 infinite loop in union; several "Unable to complete output ring"; stack overflows [C] | Reject: same failure classes |
| polyclip-ts | 0.16.8, MIT, 2024-12-17 [C] | Open: #22 wrong difference; #23, #5 output ring errors; #28 small integer polygons [C] | Weak; bignumber.js may hurt the 16 ms budget [U] |
| clipper2-js (current) | 1.2.4, BSL, 2024-01-01, no release since [C] | #5 open: MinkowskiSum hangs on concave input [C] | Replace |

Web Worker with a timeout and `terminate()` guards a hung synchronous call [C], but WebKit bugs report `terminate()` failing on busy loops (WebKit 131078, 202992, 233980) [C]. Respawning a worker costs the frame. Use it as a last resort, not the first fix.

Recommendation: add clipper2-ts 3.0.1 (needs the candidate's approval, outside D1). Gate the swap on a replay of every failing input in `runs/2026-12-22-overnight/findings/S3*.md`, the validator's probes, and the compute p50 timing. If it fails the gate, try clipper-lib.
