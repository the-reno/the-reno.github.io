# Job Tracker database

[Jobs](https://jobs.ronu.one/) offers a public browser demo and a private workspace per account. The [GitHub Pages copy](https://ronu.one/job-tracker/) runs the browser demo and links to Jobs for sign-in.

## How to use it

1. Choose **Create account** on Jobs. Enter your email address and a password with at least 8 characters, one uppercase letter and one special character such as !, @ or #. A number is optional. Save your password securely. The email address serves as a sign-in ID. Email verification and password resets are unavailable.
2. Start an application with a job description. Changes save to the account when the header says **Saved**.
3. To copy a previously saved demo, choose **Import browser data** while the account is empty. Confirm the counts. This includes all local examples and leaves the browser copy intact. No browser records are imported automatically.
4. On another device choose **Sign in**. Enter your email address or select **Use an existing username** for an older account. Reload to fetch the latest data. If a save conflicts, download your unsaved changes before reloading, then reapply those edits.
5. Sign out on shared computers. Signing out returns to the local demo. The public demo's **Reset demo** only resets browser data.

## Connect and Chat

1. Open [Connect](https://jobs.ronu.one/?view=connect). Copy the install prompt into Muse. Check the host and wait for its secure connect card.
2. Sign in to Jobs and issue a key. Copy it once into that card. Never paste a key into this site, a prompt or a conversation. Use Regenerate to replace a lost key, or Revoke to stop access.
3. The first successful authenticated call from the user's AI sets Connected and the last-call time. Signing in and website status checks do not count.
4. Send a message from [Chat](https://jobs.ronu.one/?view=chat). Ask Muse to check the inbox. The site queues messages and shows replies. Your own AI does the work. No schedule is created by the website. Older conversations are available read-only on that account.
5. List operations leave items queued. Opening a specific item with a key marks it picked up. The final reply marks it replied. Each submitted message has an idempotency ID to prevent duplicate sends on a network retry.

The Connector contract and Job Tracker skill v1 are served as public Markdown files at `/api/v1/CONNECTOR.md` and `/api/v1/job_application_workflow.md`. Protected endpoints use a signed-in website session or a scoped Bearer key. The two cannot be combined. The AI can read the owner's inbox and tracker, post replies, and add or update applications. It cannot manage keys, impersonate the user in Chat, submit an application, or clear the inbox. The app sends no data to a model provider.

## Tables and ownership

```mermaid
erDiagram
    ACCOUNTS ||--o{ SESSIONS : authenticates
    ACCOUNTS ||--o| CHAT_CONVERSATIONS : owns
    CHAT_CONVERSATIONS ||--o{ CHAT_MESSAGES : contains
    ACCOUNTS ||--o{ COMPANIES : owns
    COMPANIES ||--o{ CONTACTS : employs
    COMPANIES ||--o{ POSITIONS : lists
    POSITIONS ||--o| APPLICATIONS : tracks
    CONTACTS o|--o{ APPLICATIONS : supports
    APPLICATIONS ||--o{ ACTIVITIES : records
```

| Table | Main fields |
| --- | --- |
| `accounts` | User ID, unique email or existing username, password salt and verifier, revision, timestamps |
| `sessions` | Hash of an opaque session token, account ID, expiry |
| `companies` | Company, portal URL, login status label, notes, last check |
| `contacts` | Company ID, name, position, phone, email |
| `positions` | Company ID, job description, title, salary, location, posting URL, dates, archive flag |
| `applications` | Position ID, contact at the same company, status, résumé link, next step, follow-up, outcome |
| `activities` | Position ID, sequence, date, event description |
| `chat_conversations` | Account ID, thread ID, creation time, latest sequence and temporary reply lease |
| `chat_messages` | Account ID, thread ID, sequence, turn ID, sender role, text and server timestamp |
| `auth_limits` | Time-bounded hashed request buckets for authentication and chat throttling |
| `tracker_schema` | Installed schema version |

The [schema](../../docs/job-tracker/database/schema.js) uses composite foreign keys so company, position and contact references are constrained to the same account. [State mapping](../../docs/job-tracker/database/state.js) converts between the original table format and relational records. The [Pages Function](../../docs/job-tracker/functions/api/tracker.js) resolves the account from an expiring, HTTPS-only session. No database credentials belong in the HTML.

New accounts use a trimmed, lowercase email in the existing unique `accounts.username` column. The account ID still owns the records. Registration validates the email and password in the form and on the server. The browser sends the password over HTTPS at registration so the server can enforce the rules and bind it to the browser's PBKDF2 output. D1 stores only the salt and verifier. Subsequent sign-ins send a derived proof. The original sign-in method stays available for accounts created with usernames.

Each save checks the account revision and active session in an atomic D1 batch. A stale or mismatched session cannot overwrite another copy. Only changed values are updated. On a private save failure the page warns the user and offers a local download. It never silently switches private edits to demo storage.

## Deployment and checks

- Project `ronu-jobs` has its root at `docs/job-tracker`. Its production D1 binding is `JOBS_DB`. The browser and function use the same origin. The function rejects other hostnames.
- Pages builds `index.html` into `dist` and compiles the sibling `functions` directory. Include the HTML in releases while the build watch list only includes `docs/job-tracker/index.html`, or trigger a build for backend-only changes.
- The production bindings in the Pages Wrangler file use `JOBS_DB` for ronu-jobs and `DB` for jobs-tracker. The new database holds `api_keys` (one SHA-256 hash per account, never plaintext), `inbox_messages` and `api_activity` (last operation timestamps only). The first request installs the additive connector schema. Authorize with the existing site cookie. Both databases use the same account UUID.
- The Pages Function runs the Connector handler directly unless the optional `JOBS_API` service binding points to the separately deployed jobs-api Worker. Only configure that binding once the service is ready. Both paths use the same database IDs and key format. Preview hosts are denied.
- The first request installs version 2. The upgrade from version 1 adds the two chat tables and a migration marker in one batch, preserving existing accounts and applications. Keep the version 2 initializer in any rollback.
- Run `node scripts/job-tracker/api.test.mjs`, `node scripts/job-tracker/ui.test.mjs` and `node scripts/job-tracker/chat.test.mjs` from the repository root using Node 24. Tests use transient SQLite databases, synthetic records and a simulated external client.
- Records and attachments are distinct. The tracker stores résumé links and names. File uploads are outside this version. Column visibility and widths remain specific to the browser. This version does not offer password recovery, background synchronization between already open tabs, or automated application submission.

