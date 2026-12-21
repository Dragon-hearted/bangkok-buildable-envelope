<!-- tools/list from https://generalmachines.ai/hiring/mcp/, read 2026-12-21. Descriptions verbatim. -->

## get_assignment

Read this first. With no arguments it returns the role, the rules and how the 48-hour clock works, and starts nothing. After start_assignment, pass the candidate's email and access key to re-read the full brief and see the time left.

| Parameter | Required | Description |
|---|---|---|
| `email` | no | The email the candidate started with. Leave out before starting. |
| `access_key` | no | The access key returned by start_assignment. It is also the 32-character code in the candidate's personal PDF link. |

## start_assignment

Starts the candidate's 48-hour clock on the server and returns the full assignment. This cannot be undone, paused or restarted. Before calling, show the candidate this warning word for word and wait for an explicit yes in this conversation: "The 48-hour clock runs on our server and starts the moment you start. It cannot be paused, reset or restarted. Are you sure you want to start now?" Set confirm_start to true only after they have said yes. Never start on your own initiative, and never to preview the brief. It returns an access key once; the candidate needs it for every later call, so keep it and keep it private. Calling again with the same email does not restart anything and does not show the brief or the key again.

| Parameter | Required | Description |
|---|---|---|
| `full_name` | yes | Candidate's full name. |
| `email` | yes | Email we should reply to. The submission must use the same one. |
| `confirm_start` | yes | True only if the candidate has just read the warning and confirmed they want to start the clock now. |

## time_left

Shows how much of the candidate's 48 hours is left: when they started, the deadline, the time remaining (or, after the deadline, how long the 24-hour late window stays open), and whether a submission is on record. Starts nothing and changes nothing.

| Parameter | Required | Description |
|---|---|---|
| `email` | yes | The email the candidate started with. |
| `access_key` | yes | The access key returned by start_assignment. It is also the 32-character code in the candidate's personal PDF link. |

## submit_application

Submits the finished assignment. Only works after start_assignment, with the same email and the access key it returned, and is meant to be called before the 48-hour deadline. For 24 hours after the deadline it is still accepted as a late submission: how long after the deadline it arrived is recorded with it, and the result says so. After that it is rejected. The server opens doc_url, live_url and repo_url and rejects the call if one needs a sign-in or does not exist; fix the link and call again. Returns a receipt ID. Resubmitting with the same email is allowed; the latest submission is the one that is read. Every value must come from the candidate. Ask them for anything missing instead of guessing.

| Parameter | Required | Description |
|---|---|---|
| `full_name` | yes | Candidate's full name. |
| `email` | yes | The email the candidate started with. We reply to this one. |
| `access_key` | yes | The access key returned by start_assignment. It is also the 32-character code in the candidate's personal PDF link. |
| `phone` | yes | Phone or WhatsApp number, with country code. |
| `current_city` | yes | City the candidate lives in now. |
| `bangalore_hybrid` | yes | Can the candidate work Bangalore / hybrid? |
| `linkedin_url` | yes | LinkedIn profile URL. |
| `github_url` | yes | GitHub profile URL. |
| `x_handle` | no | X / Twitter handle. Optional. |
| `portfolio_url` | no | Portfolio or personal site. Optional. |
| `project_links` | no | Links to other projects the candidate wants us to see, one per line. Optional. |
| `note` | no | Anything else the candidate wants us to know, in their own words. Optional. |
| `doc_url` | yes | Link to the one submission doc with all seven parts from section 5 of the brief. Must be viewable by anyone with the link. |
| `live_url` | yes | The live tool, same link as part 1 of the doc. Open to anyone. |
| `repo_url` | yes | The code, same link as part 2 of the doc. Must be public. |
| `resume_url` | yes | Link to the candidate's résumé, same link as in part 7 of the doc. Must be viewable by anyone with the link. |

## check_submission

Confirms what we have on record for a receipt ID. Needs the receipt ID, the email it was submitted with, and the access key.

| Parameter | Required | Description |
|---|---|---|
| `receipt_id` | yes | The receipt ID returned by submit_application, e.g. GM-7K2QX9PA. |
| `email` | yes | The email used in that submission. |
| `access_key` | yes | The access key returned by start_assignment. It is also the 32-character code in the candidate's personal PDF link. |
