# Job Tracker

[Jobs](https://jobs.ronu.one/) opens with a short introduction and email sign-in. Choose **Create account** to start a private tracker or **Explore demo** to try sample positions saved in this browser. An active session opens the Dashboard directly. The [public demo](https://ronu.one/job-tracker/?view=dashboard) also works on its own, with account links to jobs.ronu.one. Dashboard and Network share each account’s applications, companies, contacts, and logs.

## Use the tracker

Start with a job description or a company and position title. Saving a position marks it Mapped. Choose any stage in the same position form from Dashboard or Network. A mapped opening already has an application ID. Each column supports sorting. Filters & display controls a table's filters, columns and reset. The plus and minus buttons adjust a detail panel in place.

Profile includes account access and Dark or White appearance. Dark is the default. A signed-in account restores its appearance and table settings across devices. The demo remembers its choice in that browser. New accounts use email and passwords of at least eight characters with an uppercase letter and a special character. Existing username sign-ins still work. Import browser data is available for an empty account with a saved demo.

Database shows Applications, Companies, Contacts and Logs. Excel includes these four sheets, plus Codes and Fields for reference. Applications includes every position, including mapped and archived roles. Logs opens on All events in Database and Application steps in a position. Record a call, meeting, or another event with Add event. Each field change shows its Log ID, Field, From, To and UTC time. Fields changed together share an event ID. Select an editable To value or choose Change field to update an application, company, contact or appearance. The editor uses the current value, applies the usual record rules and appends the actual changes. Older entries retain their original values, even when a later correction starts from that entry. Manual and historical events retain their known time and details. The event time and the time it was recorded are separate. Column sorting carries over to Excel. Filters and pagination apply only on screen.

### Demo history

The built-in example records include linked company, contact and position creation, followed by sample status changes. Opening a previously saved demo adds one dated starting snapshot per record that lacks its own creation event or snapshot. Existing notes, log IDs, links and Excel export markers stay in place. A snapshot records what is known at migration time. The tracker leaves earlier values unknown unless they were already recorded.

Logs opens with the most recent event time first. The event sequence breaks ties. Select **Starting values** to see creations and snapshots. A dash means there is no value to display. Exports, manual actions and older notes can have no field changes.

## Excel imports

Open Database and choose **Import Excel** to download a blank template, or use **Export to Excel** to update existing records. Keep Codes with an exported workbook. It carries the export ID. Fields lists the editable columns and their rules.

1. Include any combination of Companies, Contacts and Applications. For a new row, leave the ID blank or supply a temporary key like `NEW-C1`. Reuse that key in Company ID to link contacts and positions in the same file. For an existing company, use its ID or unique name. A contact must belong to the selected company.
2. Use the Stage and Outcome dropdowns. A new position defaults to Mapped. Closed requires a closing outcome. Dates use YYYY-MM-DD. Keep phone numbers and requisitions as text. Paste values for formulas.
3. Choose **Review changes** to check each proposed addition or edit. Errors identify the affected sheet and row. Missing rows and columns are ignored. Clearing an editable optional cell removes that value. Confirming the import saves all accepted changes together. A repeated upload cannot duplicate its changes. **Undo import** is available for the most recent import until another record changes.
4. Logs are generated automatically. In an exported Logs sheet, edit an eligible **To** cell to append a correction. A correction to the latest value updates the record. An older correction updates the timeline while preserving later changes. All events retains the original evidence. Use a fresh export if the same field has changed since download.

The browser reads ordinary .xlsx workbooks up to 16 MB and 32 MB uncompressed. The account API accepts under 1.5 MB of JSON per request. For a large workbook, keep Codes and only the rows you need. The server verifies ownership, rechecks each edit against the current revision, and commits records, changes and a retry receipt together.

## Storage and deployment

Cloudflare Pages serves the tracker at jobs.ronu.one. Its Pages Function uses the existing JOBS_DB binding to ronu-jobs. Signed-in saves retain account ownership, expiry checks and revision protection. Private records stay in memory in the browser while open. A failed save offers recovery. A table setting or theme change is saved separately from tracker edits.

Version 5 adds statuses, outcomes, entity_types, sources, event_types and field_dictionary. All workspaces share these codes. Only the matching owner can access a record or its history. The logs table keeps the changes from one action together. The log_rows view exposes each field with a unique Log ID and the shared Event ID. A starting snapshot records each existing company, contact and application once, in that order. Earlier history stays available with its original dates. Reconstruction of the full set of tracked fields starts at that snapshot.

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
node scripts/job-tracker/import.test.mjs
node scripts/job-tracker/demo-logs.test.mjs
```
