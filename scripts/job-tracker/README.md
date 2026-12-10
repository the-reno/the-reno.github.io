# Job Tracker

[Jobs](https://jobs.ronu.one/) opens with a short introduction and email sign-in. Choose **Create account** to start a private tracker or **Explore demo** to try sample positions saved in this browser. An active session opens the Dashboard directly. The [public demo](https://ronu.one/job-tracker/?view=dashboard) also works on its own, with account links to jobs.ronu.one. Dashboard and Network share each account’s applications, companies, contacts, and logs.

## Use the tracker

Start with a job description or a company and position title. Saving a position marks it Mapped. Choose any stage in the same position form from Dashboard or Network. A mapped opening already has an application ID. Each column supports sorting. Filters & display controls a table's filters, columns and reset. The plus and minus buttons adjust a detail panel in place.

Profile includes account access and Dark or White appearance. Dark is the default. A signed-in account restores its appearance and table settings across devices. The demo remembers its choice in that browser. New accounts use email and passwords of at least eight characters with an uppercase letter and a special character. Existing username sign-ins still work. Import browser data is available for an empty account with a saved demo.

Database and Excel use the same four worksheets: Applications, Companies, Contacts, and Logs. Applications includes every position, including mapped and archived roles. Logs opens on All events in Database and Application steps in a position. Record a call, meeting, or another event with Add event. Each field change shows its Log ID, Field, From, To and UTC time. Fields changed together share an event ID. Select an editable To value or choose Change field to update an application, company, contact or appearance. The editor uses the current value, applies the usual record rules and appends the actual changes. Older entries retain their original values, even when a later correction starts from that entry. Manual and historical events retain their known time and details. The event time and the time it was recorded are separate. Column sorting carries over to Excel. Filters and pagination apply only on screen.

## Storage and deployment

Cloudflare Pages serves the tracker at jobs.ronu.one. Its Pages Function uses the existing JOBS_DB binding to ronu-jobs. Signed-in saves retain account ownership, expiry checks and revision protection. Private records stay in memory in the browser while open. A failed save offers recovery. A table setting or theme change is saved separately from tracker edits.

Version 4 stores one current row per opening in applications, keyed by account and the original position ID. The migration combines the previous positions, application details and requisitions in one D1 transaction. It transfers every earlier history row to logs before retiring the previous tables. Date-only entries keep their known date and within-application order. Preferences, sessions and credentials are separate. The former chat and connector routes stay retired.

The signed-in page reads the four collections from /api/tracker?format=4. An accepted record edit and its events commit together. A per-account sequence orders events, including changes in the same millisecond. One operation ID identifies each queued save across retries. Demo changes remain in the browser until explicitly imported into an empty account. Older tracker clients can still read their prior response format.

The editable frontend lives in docs/job-tracker/app. Node builds a self-contained docs/job-tracker/index.html with content hashes so both the GitHub Pages demo and the Cloudflare Pages build serve the same release. Include that generated file in commits. The Cloudflare project copies it to dist and compiles the sibling functions directory.

Run from the repository root using Node 24 or later.

```sh
node scripts/job-tracker/build.mjs
node scripts/job-tracker/api.test.mjs
node scripts/job-tracker/preferences.test.mjs
node scripts/job-tracker/ui.test.mjs
node scripts/job-tracker/logs.test.mjs
node scripts/job-tracker/field-logs.test.mjs
```
