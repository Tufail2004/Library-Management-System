# Library Management System

A library and study centre application using HTML, CSS, JavaScript, Express, Node.js and MongoDB. The frontend is a static multi-page site. The API runs separately. The build step prepares local fonts, icons and browser libraries. No frontend framework is required.

## Before upgrading an existing installation

1. Keep a verified backup and a separate staging copy. Pause old application writes during the actual cutover. The old API cannot maintain the new copy and financial records.
2. Review **every existing staff account** with the owner. The old public registration route allowed people to choose a staff role. No script can tell which existing administrators are legitimate. Retain the verified owner. Disable unrecognized accounts through Settings in a restricted environment before reopening access.
3. Use a MongoDB replica set or Atlas cluster that supports transactions and MongoDB 5.0 or newer aggregation operators. A standalone MongoDB instance cannot run multi-document transactions. Use a separate database per environment. The tests create their own local replica sets.
4. Generate a fresh random JWT signing secret before cutover. Existing usernames, password hashes and valid roles remain intact. Old sessions must sign in again. Confirm the owner can sign in on staging before replacing the running version.
5. Rehearse the migration below against staging. Count titles, compare stock, reconcile the payment ledger with receipts and check a sample of old due dates. Never run the demo seed against real data.

## Installation

Use Node.js 24.4 or later in the 24.x line for the test harness, npm, and a local mongod executable for integration tests. Run these commands in the project root.

~~~bash
npm ci --prefix backend
npm ci --prefix frontend
npm --prefix frontend run build
cp -n backend/.env.example backend/.env
~~~

Edit the local backend/.env file privately. Do not commit it. For local development use an isolated, transaction-capable development database and a unique signing secret. Do not point a local app at production.

| Backend setting | Purpose |
| --- | --- |
| MONGO_URI | Private connection value including the intended database name. Store it on the server only. |
| JWT_SECRET | Required random signing secret, at least 32 characters. Use a password manager or secret generator. |
| PORT | Defaults to 5000 for a local server. |
| FRONTEND_ORIGINS | Exact comma-separated allowed browser origins without paths or trailing slashes. The example permits localhost and 127.0.0.1 on port 8080. Set the deployed Vercel frontend origin explicitly in the hosted backend. |
| TRUST_PROXY_HOPS | Optional. Configure only for the verified number of trusted reverse proxies in front of Express. A wrong value can group legitimate users or allow spoofed client addresses. |
| CRON_SECRET | Separate random value of at least 32 characters for the bearer-protected reminder endpoint. Leave blank to disable scheduled access. |
| WHATSAPP_WEBHOOK_URL, WHATSAPP_WEBHOOK_TOKEN | Optional server-side HTTPS adapter and private bearer token. |

The frontend selects a loopback API on local hosts. On deployed hosts frontend/config.js retains the original Render API URL. To move the API, change that public URL before building. A static frontend cannot read private hosting environment variables. No secrets belong in a frontend file, build output, screenshot or issue report.

## Migrate safely

The default migration is a read-only preflight. It does not create indexes. Run it with backend as the working directory via npm.

~~~bash
npm --prefix backend run migrate -- --dry-run
~~~

Review the counts. Stock mismatches, missing attendance links and duplicate open attendance need manual review. Check negative or incomplete payment records against the original receipts. Resolve errors on staging without deleting history. Apply on the intended database only after checking its backup, connection and preflight. A fresh database also needs this step for the indexes.

~~~bash
npm --prefix backend run migrate -- --apply
npm --prefix backend run migrate -- --dry-run
~~~

The script creates indexes without dropping existing ones. It processes each legacy title and admission in its own transaction. Repeating the command skips converted records. If interrupted, keep writes paused, correct the reported problem and repeat the dry run and apply. A dry run does not guarantee permission to create indexes or rule out every index conflict. For rollback, stop writes and restore the verified pre-cutover snapshot to a separate database with the matching previous release. Preserve any newer records for reconciliation.

- A Book still represents a title and edition. Its copies array stores a separate barcode and status for each item. Active historical loans receive generated copy codes in issue order. The old database had no physical identity information. Match the labels to physical books and confirm these assignments with staff before scanning. Returned historical loans retain their original dates.
- A new Issue stores a policy snapshot. The default is 24 local calendar days, ₹10 per late day, three simultaneous books, one renewal and a three-day hold policy. The due date includes the full local day. An existing loan keeps its stored due timestamp. A legacy loan without a snapshot uses the previous ₹10 rate and Asia/Kolkata for lateness. A renewal extends the current due date. A return never implies payment.
- Review legacy returned fines in **Fines & Reports → Fines → Review**. The previous system inferred collection from return status. The upgrade excludes those uncertain amounts from both collections and receivables until an administrator confirms the evidence. This count can remain nonzero after migration.
- Seat dates are inclusive civil dates. A new monthly membership normally ends the day before the next anniversary, clamped for short months. Old end dates are preserved. An admission keeps cumulative charges, payments and changes. The old application did not retain every prior renewal charge, so missing historical receivables cannot be reconstructed automatically.
- Financial arithmetic uses integer paise. The migration imports each embedded payment once, using one deterministic source ID per original entry. It uses the old paid total only when no payment history exists. Legacy rupee fields remain for compatibility. A locker amount is a portion of its receipt. Refunds reduce income and reopen the balance on a live charge. Cancelling ends future collection for that admission. It does not refund past receipts. A refund must be recorded separately.
- SeatEntry gains a member reference and a unique constraint on open visits. Review missed exits on the Attendance tab. A visit older than 24 hours is excluded from live presence and flagged for correction. It still blocks another check-in. An administrator can enter the actual times and a reason. Completed visit durations use real timestamps.
- New collections store settings, a cash ledger, reservation and renewal requests, per-account notifications, audit events and login attempt counters. New indexes cover copy codes, open loans, member and seat activity, receipts, requests and notifications. Member and title removal archives records. Retired copies keep their identifiers.

## First administrator

Skip this on an installation with an existing administrator. For a new installation only, run the following in a private Bash terminal after applying the migration. Use one operator and run it once. The command refuses to create another owner if an administrator exists. It never prints the password.

~~~bash
read -r -p "Administrator username " FIRST_ADMIN_USERNAME
read -r -s -p "Administrator password " FIRST_ADMIN_PASSWORD
export FIRST_ADMIN_USERNAME FIRST_ADMIN_PASSWORD
npm --prefix backend run first-admin
unset FIRST_ADMIN_USERNAME FIRST_ADMIN_PASSWORD
~~~

Use 3–60 letters, numbers, dots, dashes or underscores for the username. First-admin setup, staff account creation in Settings, and password changes require at least 10 characters. The registration page requires at least 5 characters for both roles. All of these flows cap passwords at 72 UTF-8 bytes.

## Start locally

Start the API and static server in separate terminals from the root. If using the local portfolio replica set configured on port 27028, restart it after a reboot with `mongod --fork --dbpath backend/db-data/portfolio --bind_ip 127.0.0.1 --port 27028 --replSet portfolioLocal --logpath backend/db-data/portfolio/mongod.log`.

~~~bash
npm --prefix backend start
~~~

~~~bash
npm --prefix frontend run build
npm --prefix frontend start
~~~

Open [the local login page](http://localhost:8080/login.html). Rebuild the frontend after editing its source. The local static server reads frontend/dist and accepts both clean and .html URLs. It binds to loopback. Opening raw HTML files directly bypasses the build and cannot load the local modules correctly.

## Operating the system

- **Administrator** creates staff, sets lending and admission policies, manages accounts, reviews audit records, corrects attendance, waives fines and records income, expenses and refunds.
- **Librarian** manages circulation, inventory, members, admissions, attendance, operational reports and authorized collections. Full financial management and protected settings require an administrator.
- **Portfolio demo** registration immediately enables the chosen staff role in a shared demo library. Its MongoDB database uses the private database name plus `_portfolio_demo`. The backend database credentials need access to both databases.
- **Scanning** supports the original title and member QR formats, physical Code 128 labels, ISBNs and manual entry. USB readers should send Enter after the code. Use HTTPS or localhost for camera access. Several loans against one ISBN require a specific copy at return. Use Books → Details to print one label or a sheet. Use the browser print dialog to save cards, labels, statements and receipts as PDF. Check A4 scale with your printer.
- **Inventory import** uses the CSV headers generated by Books → Export CSV. The required headers are title, author and isbn. Each valid row creates a title. Row errors are reported separately. The import does not overwrite an existing ISBN or restore loan history. A title supports up to 2,000 current copies. Use trusted HTTPS image URLs.
- **Study centre** keeps the original 4-hour, 8-hour and trial plans. Configure actual prices and shifts under Settings → Seats and shifts. For example, set a six-hour morning plan at 06:00 or a six-hour evening plan at 16:00. For a full day use the centre's opening duration or 24 hours if always open. Daily, weekly, monthly, quarterly and annual billing periods are available. Equal opening and closing times mean 24-hour operation. Slot end times are exclusive. A paused member retains the seat. The map shows the selected time and marks current physical presence separately. An out-of-shift check-in is flagged. Holidays block new attendance and starts.
- **Finance** records money received or spent. It does not process a bank or card payment. Record seat and locker collections from the admission, and fines from the fine report. Use Finance for additional registration fees, other income and expenses. The ledger uses INR throughout. A currency selector cannot safely reinterpret historical amounts as a different currency. Net income subtracts refunds, and profit subtracts expenses. Filter an individual month and export a statement. Category-filtered locker and membership reports show the relevant portion of each combined receipt.
- **Analytics** uses check-in and exit intervals for distinct seats used by date and occupied seat-hours by hour. An occupied hour means at least one visit during that clock hour. Admission reports also show planned busy hours. Membership growth counts new seat admissions. Payment method distribution counts original payments. Loan report filters use issue dates. The chart of returns uses actual return timestamps. The detailed charts are in Fines & Reports → Analytics.
- **Compatibility** existing API route families remain under /api. Lists accept page and limit with a maximum of 100 rows and return items, page, limit and total when paged. Older array-style calls return a bounded first page. New sessions use sessionStorage and expire after eight hours. Sign-out revokes all sessions on the account.

## Reminders

The in-app bell refreshes on page load with a one-minute per-user throttle. A unique key per event and recipient preserves read state across refreshes. A daily job is configured in backend/vercel.json for 08:00 India time when deploying the API to Vercel. For the existing Render API, configure an external scheduler to call GET /api/cron with the CRON_SECRET bearer credential in a private header. Do not put tokens in URLs. Use one scheduler. There is no permanent Node timer.


## Tests

~~~bash
npm --prefix backend test
npm --prefix frontend run build
~~~

The Node suite starts isolated local replica sets using temporary directories and random database names. It overrides MONGO_URI, JWT_SECRET and messaging mode before loading the server. No real account or production database is required.

For the optional browser suite, first stop the local static server so port 8080 is free. Install Playwright in a temporary tools directory. From the repository root in Bash run the following.

~~~bash
test_tools=$(mktemp -d)
npm install --prefix "$test_tools" playwright
"$test_tools/node_modules/.bin/playwright" install chromium
NODE_PATH="$test_tools/node_modules" node backend/test/browser.cjs
~~~

The browser test also accepts CHROMIUM_PATH for an existing executable. It uses temporary records. Confirm real camera, scanner, printer, scheduled delivery and production hosting separately.

## Publish manually

No deployment or Git push is part of the migration or tests. A push to a connected production branch can trigger an automatic build. Check hosting branch settings before pushing.

~~~bash
git status --short
git switch -c library-study-centre
git add .gitignore README.md IMPLEMENTATION_PROGRESS.md backend frontend
git diff --cached --stat
git diff --cached --check
git diff --cached
~~~

Confirm no credentials, database files, node_modules or dist files are staged. When ready, commit and push the review branch.

~~~bash
git commit -m "Upgrade library circulation, study centre operations and staff access"
git push -u origin library-study-centre
~~~

1. Use staging first with a separate database. Set the backend root to backend, use npm ci and npm start for Render, or use backend/vercel.json for a separate Vercel API project. Configure server secrets, MongoDB access and exact frontend origins. Run the migration manually against the intended database.
2. For the existing Vercel frontend project use root frontend, build command npm run build, output dist and the static project preset. Check frontend/config.js points at the desired API before building any preview. A non-local preview otherwise targets the existing Render URL.
3. Deploy matching backend and frontend revisions during the write freeze. In Vercel, select the intended commit under Deployments and deploy or redeploy it. Verify sign-in, protected endpoints, pre-existing data, browser origin permissions, clean URLs and scheduler logs. Reopen access only after the owner has verified staff roles and financial totals.

## Local performance checks

Build the frontend with `npm --prefix frontend run build`. Run `node backend/test/performance.cjs` with Playwright available to Node and `mongod` on PATH. Set `CHROMIUM_PATH` if using an existing Chromium executable. The benchmark starts its own MongoDB replica set and API, and uses port 8080 for the frontend. It prints the median of three runs, with 60 ms simulated browser latency and direct loopback timings for the API. For a baseline, run the same benchmark against a separate checkout and build of the earlier revision.

The existing migration can add indexes for catalogue sorting, expired holds, unread notifications, and open attendance.
