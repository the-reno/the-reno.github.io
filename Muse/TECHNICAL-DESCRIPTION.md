# Job Tracker (jobs.ronu.one) — Technical Description of the Current Version

Date: December 10, 2026
Version inspected: commit `42fb2b38dd77bba229f8456d3fe6d78cd9daa736` on `main`
("Replace hosted AI chat with a per-account Connector inbox and add Connect to Job Tracker"),
the current head of the repository and, per the repository's own deployment notes,
the version serving https://jobs.ronu.one/.

Purpose: describe the current version for technical validation. This document
changes nothing. It was added under `Muse/` only; no existing code, config,
data, or site behavior was modified.

Method: read-only inspection of the source in this repository
(`docs/job-tracker/`, `scripts/job-tracker/README.md`) plus a signed-out,
read-only look at the live site. No account was created, no sign-in was
performed, no message was sent, and no API key was issued. Where a view needs
sign-in, it is described from source code and marked as such.

Images: the four view figures in section 3 are real screenshots of
https://jobs.ronu.one/ captured on December 10, 2026 in a fresh, signed-out
browser profile at a 1440x900 viewport (Applications, `?view=dc`,
`?view=chat`, `?view=connect`). No account was created and nothing was
submitted. Signed-out, the tracker views show only the anonymized demo seed
(fictional companies, "$100 to $100" salaries, `example.com` links), and
Chat and Connect show their signed-out prompts, so the screenshots contain
no real personal data. Each PNG screenshot is embedded as a base64 data URI
inside its SVG file under `Muse/images/`, because the GitHub connector used
for this push accepts UTF-8 text files only. The architecture figure in
section 1 remains a schematic diagram drawn from the source.

No secrets, keys, tokens, passwords, database IDs, or real personal data
appear in this document. Secret handling is described generically.

---

## 1. Where the code lives (repository finding)

There is no repository literally named "ronu.jobs". The jobs.ronu.one code
lives in this repository, `the-reno/the-reno.github.io` (public), under
`docs/job-tracker/`:

| Path | Role |
| --- | --- |
| `docs/job-tracker/index.html` | The entire front end: one self-contained HTML file (~1,489 lines, ~109 KB) with inline CSS and JavaScript. No framework, no build step, no external assets. |
| `docs/job-tracker/wrangler.toml` | Cloudflare Pages project config: project name `ronu-jobs`, build output `./dist`, two production D1 bindings (`JOBS_DB`, `DB`). |
| `docs/job-tracker/functions/api/tracker.js` | Pages Function for the website's own account/tracker API (`/api/tracker`). |
| `docs/job-tracker/functions/api/v1/[[path]].js` | Pages Function entry point for the Connector API (`/api/v1/*`). |
| `docs/job-tracker/database/schema.js` | D1 schema (v1) plus additive chat migration (v2), lazy initializer. |
| `docs/job-tracker/database/state.js` | Translation between the browser's tracker state format and relational rows; load/save with optimistic-concurrency revision lock. |
| `docs/job-tracker/database/chat.js` | Read-only access to the legacy (pre-Connector) chat archive. |
| `docs/job-tracker/database/connector/api.js` | Connector API routing, credential identification, key management, connection status. |
| `docs/job-tracker/database/connector/inbox.js` | Inbox queue logic (queue, list, pick up, reply, clear). |
| `docs/job-tracker/database/connector/tracker.js` | Connector tracker reads/writes (applications, positions, companies). |
| `docs/job-tracker/database/connector/common.js` | Shared validation, body-size limits, error type. |
| `docs/job-tracker/database/connector/resources.js` | Embedded public Markdown (Connector contract, skill v1) and the connector D1 schema. |
| `docs/job-tracker/data/*.json`, `LinkedIn_Contacts_Anonymized.csv` | Anonymized demo data files (also embedded as seed data in `index.html`). |
| `scripts/job-tracker/` | Operator README and Node test suites (`api.test.mjs`, `ui.test.mjs`, `chat.test.mjs`, `local-d1.mjs`). Not deployed. |
| `job-tracker/index.html` (repo root) | A separate static copy of the tracker page (anonymized demo), not the jobs.ronu.one app. |

The same `docs/job-tracker/index.html` is also reachable as the GitHub Pages
copy at ronu.one/job-tracker/. The page decides at runtime whether it is the
"database host": only `https://jobs.ronu.one` enables accounts, saving, Chat,
and Connect. On any other host it runs as a browser-local demo and links to
jobs.ronu.one for the private tracker.

![Architecture](images/architecture.svg)

## 2. Architecture overview

- **Front end:** single-page app, four tab views (Applications, Daily Check,
  Chat, Connect) in one HTML file. All rendering is client-side string
  templating with HTML escaping (`esc()`); a strict Content-Security-Policy
  meta tag (`default-src 'none'`, inline script/style only, `connect-src
  'self'`) and `referrer: no-referrer` are set in the page head.
- **Back end:** two Cloudflare Pages Functions on the same origin. No other
  server code. Both functions pin the hostname: requests whose origin is not
  exactly `https://jobs.ronu.one` are rejected (404), and cross-origin or
  cross-site fetch metadata is rejected (403). Preview hosts are denied.
- **Databases:** two Cloudflare D1 (SQLite) databases, bound in production
  only (branch previews get no production databases):
  - `JOBS_DB` (database `ronu-jobs`): accounts, sessions, tracker records,
    legacy chat archive.
  - `DB` (database `jobs-tracker`): Connector API keys (hashes only), inbox
    messages, API activity.
  Both databases key rows by the same account UUID. There are no foreign
  keys across databases; cross-database consistency is enforced in code
  (for example, an API key is accepted only if the account still exists in
  `JOBS_DB`).
- **Optional Worker:** if a `JOBS_API` service binding is configured, the
  `/api/v1` Pages Function forwards requests to a separately deployed
  jobs-api Worker instead of running the handler itself. The committed
  `wrangler.toml` has no such binding, so in the current version the Pages
  Function runs the Connector handler directly. The Worker code is not in
  this repository.
- **AI:** the site runs no AI of its own. There is no model-provider call
  anywhere in the current code (the previous hosted-AI chat was removed in
  the inspected commit; its endpoints now return HTTP 410). Each user
  connects their own Muse, which does the AI work through the Connector
  API, scoped to that user's account. The site stores the tracker and the
  messages and supplies the workflow (Connector contract + skill file).

## 3. Pages and views

One page, four views, switched by tabs. The initial view comes from the
`?view=` query parameter: `dc` (Daily Check), `chat`, or `connect`;
anything else opens Applications. A top bar shows the title, a sync/status
line ("Demo · saved in this browser", or the signed-in email plus
Saving…/Saved), and account controls (Reset demo / Sign in / Create account,
or Import browser data / Sign out when signed in).

Signed-out, the tracker views show the anonymized demo seed (4 fictional
companies, 15 positions, 7 applications, salaries shown as "$100 to $100",
`example.com` links), editable and persisted in the browser only. Signed in,
the same views show the account's private data loaded from D1. Chat and
Connect are usable only signed in; signed-out they show sign-in prompts
(described from source).

### 3.1 Applications

![Applications view screenshot, signed-out, December 10, 2026](images/view-applications.svg)

- Toolbar: free-text search (company, role, status, keywords), result count,
  Clear filters, a Columns menu (toggle Location / Published / Deadline,
  reset columns), and Add application.
- Status filter chips above the table.
- Table columns: Company, Area, Position, Location (hidden by default),
  Published (hidden by default), Deadline (hidden by default), Date (date
  found), Status. Header cells sort (Company, Area, Position, Deadline,
  Date, Status) and drag-resize; a filter row offers dropdowns for Company,
  Area, Deadline, Date, Status and a text filter for Position. Column
  visibility and widths persist in `localStorage`
  (`jt-demo-colvis`, `jt-demo-colw`) in both demo and signed-in use.
- Detail card for the selected application: company (link to Daily Check)
  and role heading; status pill, status date, and a status dropdown;
  outcome line when closed; resume link/name; posting link; Date found /
  Published / Deadline boxes; Location, Area, Salary, Submitted boxes;
  collapsible job description; linked company contact selector with
  add-contact; Next step textarea with "Mark done"; follow-up date;
  collapsible Activity history (dated log, newest first, add-activity);
  collapsible edit form (company, role, location, area, salary, dates,
  submitted date, posting link, resume file name/link). Edits save
  automatically (debounced for text fields).
- Empty state prompts to start from a pasted job description.
- Add application dialog: paste the job description; a client-side heuristic
  parser (`parsePosting`) pre-fills company, title, area, location, salary,
  posting URL, published/deadline from labelled lines and patterns. The user
  confirms/edits fields before saving. Duplicate detection: same posting URL,
  or same company + normalized title, opens/links the existing record instead
  of creating a second one.

Statuses (fixed list, enforced client- and server-side): `Found`,
`Resume Tailored`, `Application Prepared`, `Ready to Submit`, `Submitted`,
`Interview`, `Offer`, `Closed`. A position with no application shows as
"Noted". Closing asks for an outcome from: Offer accepted, Offer declined,
Not selected, Withdrawn, Position filled, Did not apply, Other. Moving to
Submitted/Interview/Offer stamps a submitted date if none exists; every
status change appends a dated activity-history entry. Area is free text
(a macro label such as Structuring, FX Sales, Trade Finance); there is no
server-side area taxonomy.

### 3.2 Daily Check

![Daily Check view screenshot, signed-out, December 10, 2026](images/view-daily-check.svg)

- Left: watchlist companies with non-archived position counts, plus an
  add-company form (name required; careers/listing URL, login status, notes
  optional).
- Right: selected company panel — name with "Portal link", a Login line with
  a Saved / Not set up pill, "N positions · Last checked …", collapsible
  Notes textarea, and a Positions section (count pill, "n noted, m applied",
  archived toggle).
- Positions table: Area, Position, Date, Status (status pill or "Noted"),
  drag-resizable columns (widths in `localStorage` `jt-demo-posw`). Beside
  it, a position detail card: title, click-to-change status, Area/Location
  and Salary/Date-found boxes, job description, and actions Open posting,
  Add application (creates the linked application) or Open in Applications,
  Archive/Restore. Archived positions are hidden from the active list but
  kept in the data.
- "+ Add a position" uses the same paste-a-posting dialog, scoped to the
  company.
- Contacts section: table of the company's people (name, position, phone,
  email) with add/edit/remove. A contact can be linked to an application of
  the same company.

Applications and Daily Check are two views of one dataset: a position has at
most one application, linked by a shared ID; status shown in Daily Check is
derived from the linked application when one exists.

### 3.3 Chat (per-account inbox)

![Chat view screenshot, signed-out, December 10, 2026](images/view-chat.svg)

- "Message your AI": the signed-in user types a message or pastes a job
  description (max 16,000 characters) and sends it into their private inbox
  on the site. The site only queues it. Delivery states are shown per
  message: Queued → Picked up → Replied. Replies appear as "Your AI"
  bubbles (an interim reply shows "Your AI · In progress").
- The view polls while visible (about every 5 s while a message is
  unreplied, 18 s otherwise) and refreshes the tracker if the account
  revision changed (i.e. the user's Muse updated it through the API),
  provided there are no unsaved local edits.
- Sending is idempotent: each draft gets a client-generated request UUID, so
  a network retry cannot duplicate the message. Pasting or typing anything
  that looks like an API key is blocked client-side and rejected server-side.
- Clear chat deletes all inbox messages, guarded by a cursor check so a
  message or reply that arrived concurrently forces a re-confirmation.
- "Previous conversation" (when present) shows the legacy hosted-chat
  history read-only; the connected AI cannot see it, and it is never sent to
  the Connector.
- Signed-out or on the demo host, the view explains that sign-in on
  jobs.ronu.one is required (from source).

### 3.4 Connect

![Connect view screenshot, signed-out, December 10, 2026](images/view-connect.svg)

Three steps:

1. **Install in Muse** — a read-only install prompt to copy into the user's
   own Muse, instructing it to read the public Connector contract, install
   skill v1, and request a secure connect card; the key must never be typed
   into the website, a chat box, or the prompt.
2. **API key** — signed-in users issue, regenerate, or revoke their single
   per-account key. A new key is shown once, masked, with Show/Copy/Dismiss;
   it is auto-forgotten after 5 minutes, on leaving the view, on copy, or on
   page hide, and is never stored in the browser or sent by the browser.
3. **Verify the connection** — a status badge (Not connected / Waiting for
   your AI / Connected) and last-call time. The page polls status (about
   every 4.5 s while waiting, 20 s otherwise). "Connected" is set only by
   the first successful authenticated API-key call, not by signing in or by
   website status checks.

The footer links the downloadable skill file. Signed-out, step 2 shows
"Sign in to issue a key" (from source).

## 4. Client-side logic and state

- **State shape (`DATA`):** `{ companies: [...], positions: [...],
  applications: [...], records: {...}, lastId }`. Companies are objects
  (`id, name, url, login, notes, last_checked, contacts[], count`).
  Positions and applications are positional tuples (a legacy compact format):
  - position: `[companyId, area, title, location, salary, foundISO,
    statusOrNull, postingUrl, id]`
  - application: `[companyLabel, area, title, location, foundISO,
    publishedISO, deadlineISO, status, statusDateISO, salary, postingUrl,
    resumeName, resumeUrl, nextStep, positionId]`
  - `records[positionId]`: `{ id, description, contact, due (follow-up),
    submitted, outcome, history: [[dateISO, text], ...], archived,
    published, deadline }`.
- **Demo mode:** state loads from `localStorage` key `jt-demo-v1` if present,
  else from the embedded anonymized `SEED_DATA`; every change saves back to
  `localStorage`. Reset demo clears the four `jt-demo-*` keys and reloads.
  Nothing leaves the browser.
- **Signed-in mode:** state loads from `GET /api/tracker`; every change
  queues a whole-state save (`POST /api/tracker`, action `save`) carrying
  the account revision. Saves are serialized client-side; a 409 (newer copy
  saved elsewhere) or 401 stops saving and offers a JSON download of the
  unsaved changes plus reload. Private edits are never silently written to
  demo storage. A `BroadcastChannel` notifies other tabs of session changes;
  `beforeunload` warns about unsaved edits or an unsent chat draft.
- **Import browser data:** offered only when the signed-in account is empty
  and demo data exists in the browser; copies the demo state (including
  sample rows) into the account after a confirmation showing counts. The
  browser copy is left intact. Nothing is imported automatically.
- **Dates** are ISO `YYYY-MM-DD` strings in data, displayed as DD/MM/YYYY in
  tables and "DD Mon" in the detail card.
- The browser never sends the API key; website requests use only the session
  cookie. Connector calls from the page additionally send
  `X-Ronu-Tracker: 1` and `X-Ronu-Account: <account id>` headers.

## 5. Accounts and authentication

Implemented in `functions/api/tracker.js` with client support in
`index.html`:

- **Sign-up is open** to anyone with an email address. There is no invite
  code, allowlist, or email verification in the current code (see §9, gaps).
- **Identity:** trimmed, lowercased email stored in the unique
  `accounts.username` column. Older username-based accounts can still sign
  in via "Use an existing username".
- **Password rules:** at least 8 characters, one uppercase letter, one
  special character; number optional; max 256 characters. Enforced in the
  form and again on the server. No password recovery or reset exists.
- **Password handling:** the browser derives a proof with PBKDF2-SHA-256
  (600,000 iterations, salt bound to site + username + per-account random
  salt). At sign-up the password itself is also sent over HTTPS so the
  server can enforce the rules and bind it to the derived proof; D1 stores
  only the salt and a verifier hash, never the password. Sign-in sends only
  the derived proof. Verifier comparison is constant-time; the salt endpoint
  returns a random salt for unknown emails to avoid account enumeration.
- **Sessions:** opaque 32-byte random token in a `__Host-` prefixed cookie
  (`Secure; HttpOnly; SameSite=Strict; Path=/`, 7-day expiry). Only the
  SHA-256 hash of the token is stored. Logout deletes the session row.
- **Throttling** (`auth_limits`, hashed time-bucketed counters): auth
  attempts 55/10 min per IP, sign-ups 8/hour per IP, logins 14/10 min per
  username. Expired sessions and limit buckets are pruned opportunistically
  at sign-in.
- **Request guards:** exact-origin check, `Origin`/`Sec-Fetch-Site` checks,
  POSTs require `X-Ronu-Tracker: 1`, JSON content type required, 1.5 MB
  body cap, generic error messages (no database or request details leaked),
  `Cache-Control: private, no-store` on API responses.

## 6. Database structure

Schemas are defined in code and installed lazily on first request
(`CREATE TABLE IF NOT EXISTS`, in one batch). All tables are SQLite
`STRICT`. Child IDs are scoped per account; composite foreign keys constrain
company/position/contact references to the same account. Deletes cascade
from `accounts` where declared.

### 6.1 `JOBS_DB` (database `ronu-jobs`) — `database/schema.js`

Schema version is tracked in `tracker_schema` (v1, then v2 adds the two
legacy chat tables additively, preserving existing data).

| Table | Columns (PK underlined by position) | Notes |
| --- | --- | --- |
| `accounts` | `id` TEXT PK (UUID), `username` TEXT UNIQUE (email or legacy username), `salt`, `verifier`, `revision` INT, `last_id` INT, `write_marker` TEXT, `created_at`, `updated_at` (epoch s) | `revision` is the optimistic-concurrency counter; `write_marker` gates atomic save batches. |
| `sessions` | `token_hash` TEXT PK, `user_id` FK→accounts, `expires_at` | Indexes on expiry and user. |
| `auth_limits` | `bucket` TEXT PK (hash), `hits`, `expires_at` | Throttling counters. |
| `companies` | PK(`user_id`,`id`), `name`, `careers_url`, `login_status`, `notes`, `last_checked`, `ordinal` | Watchlist companies. |
| `contacts` | PK(`user_id`,`id`), UNIQUE(`user_id`,`company_id`,`id`), `company_id` FK, `name`, `position`, `phone`, `email`, `ordinal` | People at a company. |
| `positions` | PK(`user_id`,`id`), UNIQUE(`user_id`,`company_id`,`id`), `company_id` FK, `area`, `title`, `location`, `salary`, `found`, `posting_url`, `description`, `published`, `deadline`, `archived` 0/1, `ordinal` | Noted positions; salary/dates are text (ISO dates validated at the API boundary). |
| `applications` | PK(`user_id`,`position_id`), `company_id`, `company_label`, `status`, `status_date`, `resume_name`, `resume_url`, `next_step`, `follow_up`, `submitted`, `outcome`, `contact_id` (nullable FK), `ordinal` | At most one application per position; `position_id` doubles as the stable application ID. Composite FKs to positions and contacts. |
| `activities` | PK(`user_id`,`position_id`,`seq`), `event_date`, `details` | Activity history / logbook per application. |
| `chat_conversations` (v2) | PK(`user_id`,`id`), UNIQUE(`user_id`), `created_at`, `last_seq`, `pending_token`, `pending_until` | Legacy hosted-chat thread; read-only archive now. |
| `chat_messages` (v2) | PK(`user_id`,`conversation_id`,`seq`), UNIQUE(`user_id`,`conversation_id`,`turn_id`,`role`), `role` in (user, assistant), `content` 1–16,000 chars, `created_at` | Legacy messages; never exposed to the Connector. |
| `tracker_schema` | `version` INT PK | Installed schema version marker. |

### 6.2 `DB` (database `jobs-tracker`) — `database/connector/resources.js`

Installed lazily on the first Connector request.

| Table | Columns | Notes |
| --- | --- | --- |
| `api_keys` | `user_id` TEXT PK, `key_id` TEXT UNIQUE, `key_hash` TEXT UNIQUE, `issued_at`, `last_used_at` (nullable), `minute`, `hits` | One key per account; only the SHA-256 hash of the key is stored; `minute`/`hits` implement the per-key rate limit. |
| `inbox_messages` | `id` INT PK AUTOINCREMENT, `user_id`, `request_id`, `tag`, `body` 1–16,000 chars, `status` in (queued, picked_up, replied), `created_at`, `picked_up_at`, `reply`, `replied_at`, UNIQUE(`user_id`,`request_id`) | The Chat inbox. Indexes on (`user_id`,`id`) and (`user_id`,`status`,`id`). Timestamps are ISO strings. |
| `api_activity` | PK(`user_id`,`key_id`,`operation`), `at` | Last-call timestamp per operation only; no request/response content is logged. |

### 6.3 Save model

The website saves the whole tracker state in one request. `state.js`
validates and normalizes it (status whitelist; URL scheme check http/https
without embedded credentials; ISO date checks; length caps; collection caps:
500 companies, 1,500 positions, 1,500 applications, 500 contacts per company
and 2,500 total, 12,000 activities, 1,500 history entries per record), then
applies row-level upserts and deletes for only the changed rows inside one
atomic D1 batch. The batch is gated by a conditional revision increment
plus a per-save write marker and an active-session check, so a stale tab or
mismatched session cannot overwrite another copy; conflicts return 409.

## 7. APIs

### 7.1 Website API — `/api/tracker` (`functions/api/tracker.js`)

Same-origin only; session cookie auth; JSON in/out.

| Request | Behavior |
| --- | --- |
| `GET /api/tracker` | Signed in: `{ user, revision, state }`. Signed out: `{ user: null }`. |
| `POST {action:"salt", username}` | Returns the account salt, or a random salt for unknown emails. |
| `POST {action:"signup", username, salt, proof, password}` | Creates the account, starts a session (Set-Cookie), returns the empty workspace. 409 if the email is registered. |
| `POST {action:"login", username, salt, proof}` | Verifies the proof, starts a session, returns the workspace. 401 on mismatch. |
| `POST {action:"save", userId, revision, state}` | Whole-state save with revision lock (§6.3). Returns the new revision. |
| `POST {action:"logout", userId}` | Deletes the session, clears the cookie. |
| `POST {action:"chatHistory", userId, before?, thread?}` | Pages the legacy chat archive (40 messages/page, newest cursor). Read-only. |
| `POST {action:"chatSend" \| "chatClear"}` | HTTP 410: "Chat has moved to the Connector." |

### 7.2 Connector API — `/api/v1/*` (`database/connector/`)

Two mutually exclusive credentials; combining them is rejected (403), as is
passing `key`, `api_key`, or `user_id` as query parameters (400). Account
identity always comes from the credential, never from the request body
(unexpected fields are rejected, 422).

- **Website session** (cookie + `X-Ronu-Tracker` + `X-Ronu-Account`
  headers): connection status, key management, inbox list/queue/clear.
- **API key** (`Authorization: Bearer jt_…`, 64 hex chars after the prefix):
  connection status, inbox list/pick-up/reply, tracker reads/writes. Keys
  are generated with Web Crypto randomness; if a server-side secret is
  configured in the deployment environment it is used as an HMAC pepper, so
  keys stay valid across the Pages/Worker paths. Only the SHA-256 hash is
  stored. Rate limit: 120 calls/minute per key (429 beyond). Every
  successful key call updates `last_used_at` and `api_activity`; this is
  what flips connection status to `connected`.

| Endpoint | Credential | Behavior |
| --- | --- | --- |
| `GET /api/v1/CONNECTOR.md` | public | Connector contract (Markdown download). |
| `GET /api/v1/job_application_workflow.md` | public | Job Tracker skill v1 (Markdown download). |
| `GET /api/v1/connection/status` | session or key | `{ connected, status: not_connected\|waiting\|connected, api_key_id, last_call_at }`. With a key, records a `test` activity. Signed-out returns 401 (verified live, read-only). |
| `POST /api/v1/keys` | session only | Issue the account's key (201, key shown once). 409 if one exists. |
| `POST /api/v1/keys/regenerate` | session only | Replace the key (requires current `key_id`); old key stops working immediately. |
| `POST /api/v1/keys/revoke` | session only | Delete the key; AI access stops immediately. |
| `GET /api/v1/inbox/messages?status=&before=\|after=` | session or key | Lists up to 40 messages. Status filter: `queued` (alias `new`), `picked_up` (alias `in-progress`), `replied`. Key callers listing queued/picked-up get oldest-first with an `after` cursor; other lists are newest-first with `before`. Listing never changes state. Session responses also include tracker `revision` and connection status. |
| `POST /api/v1/inbox/messages` | session only | Queue a message `{ body, tag?, request_id? }` (201). Idempotent on (`user_id`,`request_id`); same ID with different content is 409. Keys cannot impersonate the user in Chat (403). |
| `POST /api/v1/inbox/clear` | session only | Delete all inbox messages, guarded by the latest-message cursor (§3.3). |
| `GET /api/v1/inbox/messages/{id}` | key only | Read one message; reading a queued message marks it `picked_up` with a timestamp. |
| `POST /api/v1/inbox/messages/{id}/reply` | key only | `{ reply, status: "replied" \| "in-progress" }`. Only from `picked_up`; a final reply cannot be overwritten (409); replying before pick-up is 409. `in-progress` stores an interim reply and keeps the message picked up. |
| `GET /api/v1/tracker/applications` | key only | Applications with company, role, location, salary, posting/resume URLs, status, status date, next step, archived flag, plus account `revision`. |
| `GET /api/v1/tracker/positions?company=<name>` | key only | Noted positions, optionally filtered by exact company name (case-insensitive). |
| `GET /api/v1/tracker/companies` | key only | Watchlist companies with careers listing URL, login status, notes, last checked. |
| `POST /api/v1/tracker/applications` | key only | Add an application (201). Creates the company/position if needed; duplicate position (same posting URL, or same company + normalized title) is 409. Optional `revision` for optimistic concurrency. |
| `PATCH /api/v1/tracker/applications/{id}` | key only | Update an application/position in place; the position ID stays fixed. |

Connector tracker writes share the website's revision lock, validate status
against the same 8-status list, stamp `submitted` when entering
Submitted/Interview/Offer, append an activity entry
("Connector · Added/Updated application · <status>"), and enforce caps
(500 companies; 1,500 positions/applications). Reads never select password
material, session data, or contact phone/email. Request bodies are capped
at 192 KB; message/reply text at 16,000 characters; anything resembling an
API key in a text field is rejected.

What the key **cannot** do, by construction: manage keys, post as the user
in Chat, clear the inbox, read another account's data, read the legacy chat
archive, or submit a job application (there is no such operation; final
submit is left to the user, per the skill file).

## 8. Deployment

- Cloudflare Pages project `ronu-jobs`, root directory `docs/job-tracker`,
  build output `dist` (the single `index.html`), with the sibling
  `functions/` directory compiled as Pages Functions. Compatibility date
  2026-12-09. Production D1 bindings `JOBS_DB` and `DB` are declared in
  `wrangler.toml` under `env.production`; previews receive no production
  databases, and the functions reject non-production hostnames anyway.
- Per the operator README, the Pages build watch list includes only
  `docs/job-tracker/index.html`, so backend-only changes must either include
  the HTML in the release or trigger a build manually.
- Schemas self-install on first request (tracker v1→v2 additive migration;
  connector schema additive), so deploys need no separate migration step.
  Rollback note from the README: keep the v2 initializer.
- Tests (not run in this pass): `node scripts/job-tracker/api.test.mjs`,
  `ui.test.mjs`, `chat.test.mjs` under Node 24, using transient SQLite
  databases and synthetic records.
- This `Muse/` documentation folder sits at the repository root, outside
  the Pages root (`docs/job-tracker`) and outside the GitHub Pages site
  content path for the tracker, so adding it does not change the deployed
  site.

## 9. Design intent vs. current code — gaps and limitations

Honest discrepancies between the stated product design (help others in the
same job-search situation; invite-only v1; each user connects their own
Muse; the site runs no AI) and what the inspected code actually does:

1. **Sign-up is open, not invite-only.** Anyone can create an account with
   an email and password. There is no invite code, allowlist, or email
   verification. This is the largest gap versus the invite-only v1 intent.
2. **No password recovery.** A forgotten password means a lost account
   (stated in the UI and README). No email is ever sent by the system.
3. **No scheduling.** The site never polls or wakes the user's Muse;
   messages wait in the inbox until the user asks their Muse to check, or
   the user separately authorizes a schedule on their side. By design, but
   worth stating for validation.
4. **Chat is store-and-forward, not live.** Replies appear only after the
   user's Muse picks the message up; the page polls. There is no push,
   websocket, or notification channel (no email/WhatsApp/etc.).
5. **Sign-up transmits the password** (over HTTPS) for server-side rule
   enforcement and verifier binding, even though sign-in is proof-only and
   only a verifier is stored. A stricter design would avoid this.
6. **Whole-state saves.** The website API saves the entire tracker state per
   edit (diffed server-side). Simple and consistent, but bounded by the
   1.5 MB cap and the collection caps in §6.3; very large job descriptions
   can hit the limit.
7. **No file uploads.** Resumes are stored as links/names only. No
   attachments anywhere.
8. **No cross-tab live sync.** Open tabs do not merge edits; the revision
   lock turns conflicts into a download-and-reload flow. Session changes in
   another tab force a reload.
9. **Legacy chat remains in the database** (`chat_conversations`,
   `chat_messages`) as a read-only archive, and the old chat write actions
   return 410. The data is not deleted and not exposed to the Connector.
10. **Optional Worker path is untested from this repo.** The `JOBS_API`
    service-binding forwarding exists in code, but the Worker itself and
    its deployment are not in this repository; the committed config does
    not enable it.
11. **Demo seed is derived from a real tracker, anonymized.** Company and
    person names are fictional, salaries are flattened to $100, links point
    to `example.com`, and dates are shifted; role titles and next-step
    texts remain realistic. It is example data, not any user's live data,
    and signed-in accounts start empty.
12. **Area/status taxonomy:** statuses are a fixed 8-value list; areas are
    free text, so filtering quality depends on consistent user/AI input.
13. **Single key per account.** Regenerating invalidates the previous key
    immediately; there are no scoped or multiple keys, and no key expiry.
14. **Activity log is not exposed via the Connector API** (writes append
    entries, but there is no endpoint to read history, contacts, or full
    position descriptions back; `GET /tracker/positions` omits description,
    area, and dates).

## 10. Verification performed for this document

- Repository head confirmed via GitHub: `main` at
  `42fb2b38dd77bba229f8456d3fe6d78cd9daa736`; `Muse/` did not exist before
  this addition.
- Source files listed in §1 read in full (front end, both functions, schema,
  state mapping, connector modules, wrangler config, operator README).
- Live site fetched signed-out (read-only): `https://jobs.ronu.one/` and
  `?view=connect` return the tracker page shell (client-rendered; text
  extraction shows the Applications table headers), consistent with the
  source. `GET /api/v1/connection/status` signed-out returns 401, as the
  code requires.
- Not verified: signed-in behavior, actual D1 contents, Cloudflare project
  settings beyond the committed `wrangler.toml`, and the optional jobs-api
  Worker (not in this repo). Signed-in views are described from source.
