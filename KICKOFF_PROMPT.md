## Objective
Get me ready for the General Machines 48-hour assignment. Read the latest brief from their MCP server, prepare this folder, and start the clock ONLY after my explicit yes.

## Critical rules
- NEVER call `start_assignment` until you have shown the server's warning word for word and I have replied "yes" in this conversation. Any other reply means do not start.
- NEVER call `submit_application` in this session.
- Follow every hard rule in `CLAUDE.md`.

## Context
- Read `CLAUDE.md` and every file in `context/` first.
- The MCP server `general-machines` is configured with local scope for this folder. Its tools are `get_assignment`, `start_assignment`, `time_left`, `submit_application` and `check_submission`. Parameters: `context/server-tools-2026-12-21.md`.
- This session's transcript is part of the submission.

## Steps
Phase 1: read the brief (no clock)
1. Check that the `general-machines` tools are available. If they are not, stop and tell me.
2. Call `get_assignment` with no arguments. Save the result verbatim to `context/brief-latest.md`. Compare it with `context/brief-2026-12-21.md`. List each change, or say "no changes".
3. Run `git init`. Confirm that `.gitignore` covers `.secrets/`.

Phase 2: readiness check, then stop
4. In one message, ask me for:
   - my full name
   - the email to apply with
   - a confirmation that my next 48 hours are clear
   - my answer to "Can you work Bangalore / hybrid?" (the submission requires it)
5. Show the server's warning word for word, then stop and wait for my reply.

Phase 3: start (only after my "yes")
6. Call `start_assignment` with my name, my email and `confirm_start: true`.
7. Save the access key to `.secrets/access-key` and run `chmod 600` on it. Save the full brief verbatim to `context/full-brief.md`.
8. Call `time_left`. Write the start time and the deadline at the top of `DECISIONS.md`.
9. Summarize the brief in 10 lines or fewer:
   - the problem
   - the required deliverables
   - the parts of the submission doc
   - the points the brief leaves unclear
10. Make the build plan with the `planf3` skill. Give it:
    - `context/full-brief.md` as the source of truth
    - the deadline from `time_left`, with submission at least 2 hours before it
    - the parts of the submission doc
    - the rules in `CLAUDE.md`
    Ask me its interview questions one at a time. For each one, give a recommended answer.
11. When `planf3` reports its artifacts, stop and wait for my approval. Write no application code before I approve the plan.

## Action boundaries
- You may do these without asking: read files, write files in this folder, make local git commits, and call `get_assignment` and `time_left`.
- Ask me first before you: start the clock, submit, push to a remote, deploy, make a link public, add a dependency, or delete a file.

## Done when
- [ ] `context/brief-latest.md` exists and the change list is shown.
- [ ] Either I said no and the clock has not started, or all of these are true:
  - `.secrets/access-key` exists.
  - `git check-ignore .secrets/access-key` passes.
  - `context/full-brief.md` exists.
  - `DECISIONS.md` has the start time and the deadline from `time_left`.
  - `specs/<slug>/plan.md` and `specs/<slug>/plan.html` exist and wait for my approval.

## Output
Give one short status line after each phase. Give no long recaps.
