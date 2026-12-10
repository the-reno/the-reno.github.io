# Job Tracker (jobs.ronu.one)

Template connector doc for a visitor's own Muse. It describes the
Job Tracker Connector API on jobs.ronu.one: read the signed-in user's
inbox messages from the site, reply to them, and read and update that
user's job tracker. It only ever reaches the account of the user who
connected it.

> This is a template to copy into
> `~/workspace/custom-connectors/custom.jobs_ronu/CONNECTOR.md` when a
> user installs the connector. It contains no secrets. The API key
> itself lives in the registered connection `custom.jobs_ronu`, never
> in this file, a helper, or a chat.

## Connection details

| Field | Value |
| --- | --- |
| Provider slug | `custom.jobs_ronu` |
| API host | `jobs.ronu.one` |
| Base URL | `https://jobs.ronu.one/api/v1` |
| Auth scheme | API key |
| Placement | Header: `Authorization: Bearer <key>` |
| Key format | `jt_` followed by random characters, issued on the website |

## Connect the credential

- The user creates an account on jobs.ronu.one (v1 is invite-only),
  signs in, and issues an API key on the Connect tab. The key is
  shown once.
- Call `credentials.request_api_access` for provider `jobs_ronu`
  with host `jobs.ronu.one` and API-key auth in the Authorization
  header, instead of asking for the key in chat. The user enters the
  key on the secure connect card.
- Helpers get a surrogate from `dynamic_credentials.py` and place it
  in the `Authorization: Bearer` header. The real key is swapped in
  only on an approved request to `jobs.ronu.one`. Keep redirects
  disabled on authenticated requests.
- Verify the connection with a harmless read first:
  `GET /tracker/applications`. A successful call also flips the
  website account to Connected, because the API records the call.

## Operations

All operations return JSON. Every row returned belongs to the
connected user only; the API takes the user from the key, so never
send a user_id.

### Inbox

- `GET /inbox/messages?status=new` — list new (queued) messages.
  Returns id, tag, body, created_at. Other accepted filters:
  `picked_up`, `replied`. No filter lists all messages.
- `GET /inbox/messages/{id}` — read one message in full. Reading a
  queued message with the API key marks it picked up.
- `POST /inbox/messages/{id}/reply` — write a reply. Body:
  `{ "reply": "<text>", "status": "replied" }`, or `"in-progress"`
  for an interim note, which stores the message as picked up.

### Tracker

- `GET /tracker/applications` — list applications: company, role,
  posting_url, resume_url, status, status_date, next_step,
  updated_by, updated_at.
- `POST /tracker/applications` — add an application. Body needs
  `company` and `role`; optional: position_id, posting_url,
  resume_url, status, status_date, next_step.
- `PATCH /tracker/applications/{id}` — update status, status_date,
  resume_url, next_step, posting_url, company, role, or position_id.
- `GET /tracker/companies` — list watchlist companies with
  careers_listing_url, login_status, notes, last_checked_at.
- `GET /tracker/positions?company=<name>` — list noted positions,
  optionally filtered to one company by its exact name.

### Connection

- `GET /connection/status` — returns `connected`, `status`
  (`connected` or `waiting`), and `last_muse_call_at`, the last
  recorded API-key call for this user.

## Errors and recovery

- `401` — missing, revoked, or wrong key. Check the request carried
  the credential and the host is `jobs.ronu.one`; only re-run the
  connect flow with `reconnect: true` when a request that carried
  the credential is still rejected.
- `404` — the id does not exist in this user's account. Do not retry
  with another user's id; there is no cross-account access.
- `429` — basic per-key rate limit (120 requests/minute in v1).
  Slow down and retry later; do not loop.
- After an uncertain write, read the current state back before
  retrying. The first request may have completed.

## Related skills

- Job Tracker skill v1 (`job_application_workflow`): the workflow
  that uses this connector, official posting only, tailored resume,
  stop at review, submit left to the user.

## Untested in this template

The live connect flow against production jobs.ronu.one has not been
run yet, because the API is not deployed. Treat every operation
above as specified but unverified until the end-to-end test in the
jobs-api README is done.
