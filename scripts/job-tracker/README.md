# Job Tracker database

[Jobs](https://jobs.ronu.one/) offers a public browser demo and a private workspace per account. The [GitHub Pages copy](https://ronu.one/job-tracker/) runs the browser demo and links to Jobs for sign-in.

## How to use it

1. Choose **Create account** on Jobs. Choose a unique username and a password of at least 15 characters. Save both in a password manager. There is no email reset.
2. Start an application with a job description. Changes save to the account when the header says **Saved**.
3. To copy a previously saved demo, choose **Import browser data** while the account is empty. Confirm the counts. This includes all local examples and leaves the browser copy intact. No browser records are imported automatically.
4. On another device choose **Sign in**. Reload to fetch the latest data. If a save conflicts, download your unsaved changes before reloading, then reapply those edits.
5. Sign out on shared computers. Signing out returns to the local demo. The public demo's **Reset demo** only resets browser data.

## Tables and ownership

```mermaid
erDiagram
    ACCOUNTS ||--o{ SESSIONS : authenticates
    ACCOUNTS ||--o{ COMPANIES : owns
    COMPANIES ||--o{ CONTACTS : employs
    COMPANIES ||--o{ POSITIONS : lists
    POSITIONS ||--o| APPLICATIONS : tracks
    CONTACTS o|--o{ APPLICATIONS : supports
    APPLICATIONS ||--o{ ACTIVITIES : records
```

| Table | Main fields |
| --- | --- |
| `accounts` | User ID, unique username, password salt and verifier, revision, timestamps |
| `sessions` | Hash of an opaque session token, account ID, expiry |
| `companies` | Company, portal URL, login status label, notes, last check |
| `contacts` | Company ID, name, position, phone, email |
| `positions` | Company ID, job description, title, salary, location, posting URL, dates, archive flag |
| `applications` | Position ID, contact at the same company, status, résumé link, next step, follow-up, outcome |
| `activities` | Position ID, sequence, date, event description |
| `auth_limits` | Time-bounded hashed request buckets for authentication throttling |
| `tracker_schema` | Installed schema version |

The [schema](../../docs/job-tracker/database/schema.js) uses composite foreign keys so company, position and contact references are constrained to the same account. [State mapping](../../docs/job-tracker/database/state.js) converts between the original table format and relational records. The [Pages Function](../../docs/job-tracker/functions/api/tracker.js) resolves the account from an expiring, HTTPS-only session. No database credentials belong in the HTML.

Each save checks the account revision and active session in an atomic D1 batch. A stale or mismatched session cannot overwrite another copy. Only changed values are updated. On a private save failure the page warns the user and offers a local download. It never silently switches private edits to demo storage.

## Deployment and checks

- Project `ronu-jobs` has its root at `docs/job-tracker`. Its production D1 binding is `JOBS_DB`. The browser and function use the same origin. The function rejects other hostnames.
- Pages builds `index.html` into `dist` and compiles the sibling `functions` directory. Include the HTML in releases while the build watch list only includes `docs/job-tracker/index.html`, or trigger a build for backend-only changes.
- The first request initializes version 1 in a new database. Future schema changes need an explicit migration. Do not reinitialize an existing account.
- Run `node scripts/job-tracker/api.test.mjs` and `node scripts/job-tracker/ui.test.mjs` from the repository root using Node 24. Tests use transient SQLite databases with synthetic records.
- Records and attachments are distinct. The tracker stores résumé links and names. File uploads are outside this version. Column visibility and widths remain specific to the browser. This version does not offer password recovery, background synchronization between already open tabs, or automated application submission.

