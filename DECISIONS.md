# Decisions

Clock (from `time_left`, 2026-12-21T20:15:32Z):

- Start: 2026-12-21T20:14:58.960Z (UTC) = 2026-12-22 01:44 IST
- Deadline: 2026-12-23T20:14:58.960Z (UTC) = 2026-12-24 01:44 IST
- Late window closes: 2026-12-24T20:14:58.960Z (UTC) = 2026-12-25 01:44 IST
- Target submit (deadline minus 2 h): 2026-12-23T18:14Z (UTC) = 2026-12-23 23:44 IST

Format: `YYYY-MM-DD HH:MM (local) | decision | why | alternatives rejected`

2026-12-22 01:45 IST | `context/full-brief.md` is verbatim except the access key, which is replaced with a placeholder in 2 places (PDF link, key line) | CLAUDE.md hard rule 3: the key lives only in `.secrets/access-key`, and the repo must be public | Store it verbatim with the key (leaks the key in a public repo). Leave the brief out of the repo (loses the source of truth).
