# Job Tracker database

[Jobs](https://jobs.ronu.one/) offers a public browser demo and a private workspace per account. The [GitHub Pages copy](https://ronu.one/job-tracker/) runs the browser demo and links to Jobs for sign-in.

## How to use it

1. Choose **Create account** on Jobs. Enter your email address and a password with at least 8 characters, one uppercase letter and one special character such as !, @ or #. A number is optional. Save your password securely. The email address serves as a sign-in ID. Email verification and password resets are unavailable.
2. Start an application with a job description. Changes save to the account when the header says **Saved**.
3. To copy a previously saved demo, choose **Import browser data** while the account is empty. Confirm the counts. This includes all local examples and leaves the browser copy intact. No browser records are imported automatically.
4. On another device choose **Sign in**. Enter your email address or select **Use an existing username** for an older account. Reload to fetch the latest data. If a save conflicts, download your unsaved changes before reloading, then reapply those edits.
5. Sign out on shared computers. Signing out returns to the local demo. The public demo's **Reset demo** only resets browser data.

## Chat

Open [Chat](https://jobs.ronu.one/?view=chat), sign in and type a question. Use **Send** or Enter. Shift + Enter adds a line. Each account has one ongoing conversation. To start over, choose **Clear chat** and confirm. That removes all messages in that conversation across devices. Application records are unaffected.

The [chat handler](../../docs/job-tracker/database/chat.js) sends only the current message, a short job-search instruction and up to eight preceding exchanges (24,000 characters of prior context) to [Mistral Small 3.1 on Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/models/mistral-small-3.1-24b-instruct/). Older messages remain readable. Paste any details the assistant should consider. It has no access to the rest of the tracker and cannot submit applications. The public demo links to the signed-in chat.

- The browser sends plain text, a unique turn ID and the last sequence number it saw. A session identifies the account. The server builds the prompt and assigns both roles. Messages are never stored in the demo or included in an application save.
- D1 stores each message in its own row. The primary key orders messages within the account and conversation. **Show earlier messages** retrieves pages of 40 using the earliest visible sequence. No full transcript is fetched with a sign-in.
- A short database lease prevents simultaneous replies to the same conversation. The function calls the model outside the transaction. It saves both messages and advances the sequence together after checking the session again. A retry can replay a completed turn without a second model call. A failed request restores the draft in the tab.
- The input limit is 16,000 characters per message. Each response can use up to 900 tokens. The app allows eight attempts per minute and 60 per day per account, with a shared limit of 150 AI requests per day. Daily counters reset at midnight UTC. These are request limits. Cloudflare measures model usage separately in [neurons](https://developers.cloudflare.com/workers-ai/platform/pricing/).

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
- Production binds Workers AI as `AI` on the same project. Redeploy after changing bindings. There is no provider key in the browser. If the binding is unavailable, tracker saves and chat history still work.
- The first request installs version 2. The upgrade from version 1 adds the two chat tables and a migration marker in one batch, preserving existing accounts and applications. Keep the version 2 initializer in any rollback.
- Run `node scripts/job-tracker/api.test.mjs`, `node scripts/job-tracker/ui.test.mjs` and `node scripts/job-tracker/chat.test.mjs` from the repository root using Node 24. Tests use transient SQLite databases, synthetic records and a local AI stand-in.
- Records and attachments are distinct. The tracker stores résumé links and names. File uploads are outside this version. Column visibility and widths remain specific to the browser. This version does not offer password recovery, background synchronization between already open tabs, or automated application submission.

