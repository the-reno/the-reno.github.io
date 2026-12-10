# Job Tracker

[Jobs](https://jobs.ronu.one/) opens with a short introduction and email sign-in. Choose **Create account** to start a private tracker or **Explore demo** to try sample positions saved in this browser. An active session opens the Dashboard directly. The [public demo](https://ronu.one/job-tracker/?view=dashboard) also works on its own, with account links to jobs.ronu.one. Dashboard and Network share the same companies, contacts, positions and applications.

## Use the tracker

Start with a job description or a company and position title. Saving a position marks it Mapped. Starting an application links it to that position. Each column supports sorting. Filters & display controls a table's filters, columns and reset. The plus and minus buttons adjust a detail panel in place.

Profile includes account access and Dark or White appearance. Dark is the default. A signed-in account restores its appearance and table settings across devices. The demo remembers its choice in that browser. New accounts use email and passwords of at least eight characters with an uppercase letter and a special character. Existing username sign-ins still work. Import browser data is available for an empty account with a saved demo.

Database shows the current workspace in five read-only worksheets covering positions, applications, companies, contacts and activity. Select a cell to read its full value. Sort column headers or use Filters above the columns. Export to Excel downloads every row on all five sheets, including archived positions. The workbook preserves dates, phone numbers, record IDs and long descriptions. Sorting carries over to Excel. On-screen filters and pagination apply to browsing only.

## Storage and deployment

Cloudflare Pages serves the tracker at jobs.ronu.one. Its Pages Function uses the existing JOBS_DB binding to ronu-jobs. Signed-in saves retain account ownership, expiry checks and revision protection. Private records stay in memory in the browser while open. A failed save offers recovery. A table setting or theme change is saved separately from tracker edits.

Schema version 3 adds account_preferences, account_table_preferences and position_details for requisitions and fit notes. It migrates existing databases on the first tracker request. On an upgrade from version 2, old conversation tables move to archived tables inside one transaction. New databases create only active tracker tables. The former key and inbox database is detached. Retired API paths return HTTP 410.

The editable frontend lives in docs/job-tracker/app. Node builds a self-contained docs/job-tracker/index.html with content hashes so both the GitHub Pages demo and the Cloudflare Pages build serve the same release. Include that generated file in commits. The Cloudflare project copies it to dist and compiles the sibling functions directory.

Run from the repository root using Node 24 or later.

```sh
node scripts/job-tracker/build.mjs
node scripts/job-tracker/api.test.mjs
node scripts/job-tracker/preferences.test.mjs
node scripts/job-tracker/ui.test.mjs
```
