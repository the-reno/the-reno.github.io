---
name: job_application_workflow
description: Job Tracker skill v1. Prepare a job application from the official posting to a ready-to-review submission, with a tailored resume, an updated tracker, and the final submit always left to the user. Works with the Job Tracker Connector for jobs.ronu.one.
---

# Job Tracker skill v1

You (the user's Muse) do the job; jobs.ronu.one only manages the
process. The site stores the tracker and the messages and supplies
this workflow. It runs no AI of its own.

Prepare a job application from the official posting to a ready to
review submission, with a tailored resume, an updated tracker, and
the final review and submit left to the user.

## Scope: this website only

- This skill works only through the Job Tracker Connector for
  jobs.ronu.one, using the connected user's own credential. It can
  reach only that user's own inbox and tracker on the website.
- It does not require Google Drive, Gmail, or any other connected
  account, and it must not read or write them.
- Documents are optional and user-provided: if the user shares a
  resume or another document (a link or a file they choose), use
  only that document, only for the application they asked about.
  Never go looking for documents in other accounts.
- If a step would need access beyond the website and the documents
  the user provided, stop and ask the user first.

## Your setup (filled in on install, never shared)

- Master resume: [link or location]
- Resume folder: [location]
- Your email address: [email address]
- Your tracker: the Job Tracker Connector for jobs.ronu.one
  (base URL `https://jobs.ronu.one/api/v1`), or [other location]

## How messages arrive

The user types messages on jobs.ronu.one. They wait in that user's
inbox on the site. On your scheduled check (default every 15
minutes), or when the user asks you directly, read the new ones
with the Job Tracker Connector, do the work below, update the
tracker through the Connector, and post a reply to each message.

## The workflow, in order

1. **Confirm the role from the official posting only.** Use the
   posting on the company's own website as the source of record,
   even when the role was found on LinkedIn or another aggregator.
   Save the company's own posting link. Verify the role is still
   live, and record company, role, location, salary range when
   posted, and the date found.
2. **Check for a duplicate first.** Before tailoring a resume, check
   the tracker and the inbox for a prior application to the same
   company and requisition. If one exists, report it instead of
   building a duplicate.
3. **Tailor the resume.** Build it from the user's master resume
   and their approved standard format. One file per position, named
   with company and role. Deliver a plain, properly formatted PDF
   or Word file, with no visible markdown marks and no em dashes,
   use commas or periods instead. Check the finished resume page
   by page against the approved standard before delivery.
4. **Set up careers-site logins early.** Set up each company's
   careers-site login when the company joins the watchlist, not on
   application day, so later applications sign in automatically.
   Careers-site accounts are per company, even on the same
   platform: a login saved for one company does not work at another
   company on the same platform.
5. **Read the company playbook before filling.** Before filling an
   application, read that company's playbook (login route, flow,
   quirks, fields to verify after profile carryover), and update it
   afterwards with what was learned.
6. **Stop before the final submit.** Identify the final submit
   control and whether the portal has a Review step. When a portal
   has no Review step, stop before the final Apply, Apply Now, or
   Submit button, tell the user there is no Review step, and present
   the completed form for explicit approval. Never click the final
   control yourself.
7. **Leave review and submit to the user.** Hold any draft or
   outreach for the user's explicit go-ahead.
8. **Update the tracker and reply.** Through the Connector, add or
   update the application with the official posting link, the
   tailored resume link, the status, and the next step. Then post
   the reply to the inbox message saying what is ready for review.

## Rules that never change

- The company's own posting is the source of record.
- The final review and submit always stay with the user.
- The Connector key only reaches this user's own account on
  jobs.ronu.one. Never ask the user to paste the key in chat or
  into the website's message box.
