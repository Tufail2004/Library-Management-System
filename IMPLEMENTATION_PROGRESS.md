# Upgrade and verification record

The project remains Library Management System. The original static pages, Express route families, MongoDB collections and deployment split are retained. The frontend uses a static asset build and shared JavaScript modules. See [the operating guide](README.md) for installation, environment settings, migration, first administrator, test, GitHub and deployment commands.

## Implemented locally

| Area | Changes |
| --- | --- |
| Access | The server reads roles from accounts on each request. Registration requires an administrator-issued invitation for one member. Password reset uses a separate single-use code. Logout invalidates existing sessions. |
| Circulation | Each title has independently labeled copies. New loans snapshot the backend policy. Fine assessment uses calendar dates. Partial collection, waiver and review are separate operations. |
| Workspace | Shared navigation, responsive forms, tables, themes, dashboard summaries, operational alerts, search and quick actions replace repeated page controls. |
| Study centre | The map uses real bookings. Attendance uses recorded visits. A shared transaction guard serializes conflicting seat changes. Shift plans, waiting lists, lockers, pauses, transfers and renewals retain history. |
| Finance and reports | A single ledger stores integer paise and receipt numbers. Filtered reports support printing, CSV and Excel. Detailed charts load on demand. |
| Student and administration | Students access records linked to their verified member. Staff review requests. Settings, access management, event history and notification preferences are persisted. |

## New dependencies

The backend keeps its existing runtime dependencies. Frontend versions are locked in frontend/package-lock.json.

| Package | Reason |
| --- | --- |
| @fontsource-variable/inter | Self-hosted variable font |
| lucide-static | SVG symbols for navigation and actions |
| esbuild | Bundle browser libraries separately so heavy features load only when needed |
| @zxing/browser | Recognize camera barcodes and QR codes |
| qrcode | Generate library cards and compatible title QR codes locally |
| jsbarcode | Render Code 128 labels |
| chart.js | Interactive report charts |
| papaparse | Quoted CSV import and spreadsheet-safe export |
| write-excel-file | Native XLSX output |

The optional browser suite uses Playwright and Chromium as external test tools. The project does not require them to serve the app. PDF output uses the browser's Print → Save as PDF feature.

## Verification

- Reviewed the original tracked app files and configurations before editing. The supplied public URLs responded to HTTP checks. No production credentials or live dashboard account were used.
- Local frontend production build and JavaScript syntax checks passed. The browser suite measured document width at 320, 375, 425, 768, 1024, 1366, 1440 and 1920 pixels on 18 page or tab views. All 144 checks passed. Wide tables scroll within their panels.
- Chromium checked manual circulation scans, QR images, Code 128 label drawing, chart canvases, title creation, an admission with partial payment, mobile navigation, dark theme persistence, student tabs, recovery after a simulated API failure and CSV/XLSX download events.
- All eight Node tests passed, including two integration scenarios. The suite exercises legacy password login, permission checks, copy and seat races, duplicate check-ins, calendar boundaries, refunds, student isolation, policy snapshots, reservations, renewals and dry-run/repeat migrations. Each integration scenario creates a private, temporary MongoDB replica set.
- No production writes, migration, outbound messaging, push or deployment.

## Before production

- Verify the existing owner and review all staff roles because old registration allowed self-selection. Rotate the signing secret, stage the migration and reconcile ambiguous historical fines. Verify generated labels against physical copies.
- Check the real rear camera, USB scanner, A4 label stock, printed/PDF pagination and mobile devices. Browser testing used Chromium emulation and manual code entry. It did not use physical scanning equipment, a printer or a real payment service.
- Configure actual pricing and shifts. Currency is INR. Images use HTTPS URLs. For an external adapter, verify credentials, consent, provider responses and scheduler runtime separately. The default deployment does not send external messages.
- Benchmark large datasets before opening a busy installation. Interactive lists are paginated, but a complete export collects the selected pages in browser memory. Notifications process users sequentially in the scheduled job. The booking guard favors consistency over concurrent write throughput. Very large installations may need batched jobs and streaming exports.
- Validate the Render and Vercel settings with the intended environment. Do not run a staging preview against the original production API.

## Modified files (42)

- [.gitignore](.gitignore)
- [README.md](README.md)
- [backend/.env.example](backend/.env.example)
- [backend/config/db.js](backend/config/db.js)
- [backend/middleware/auth.js](backend/middleware/auth.js)
- [backend/models/Book.js](backend/models/Book.js)
- [backend/models/Issue.js](backend/models/Issue.js)
- [backend/models/Member.js](backend/models/Member.js)
- [backend/models/SeatBooking.js](backend/models/SeatBooking.js)
- [backend/models/SeatEntry.js](backend/models/SeatEntry.js)
- [backend/models/SeatLock.js](backend/models/SeatLock.js)
- [backend/models/User.js](backend/models/User.js)
- [backend/models/WaitingList.js](backend/models/WaitingList.js)
- [backend/package.json](backend/package.json)
- [backend/routes/authRoutes.js](backend/routes/authRoutes.js)
- [backend/routes/bookRoutes.js](backend/routes/bookRoutes.js)
- [backend/routes/issueRoutes.js](backend/routes/issueRoutes.js)
- [backend/routes/memberRoutes.js](backend/routes/memberRoutes.js)
- [backend/routes/seatRoutes.js](backend/routes/seatRoutes.js)
- [backend/seed.js](backend/seed.js)
- [backend/server.js](backend/server.js)
- [backend/vercel.json](backend/vercel.json)
- [frontend/auth.js](frontend/auth.js)
- [frontend/books.html](frontend/books.html)
- [frontend/books.js](frontend/books.js)
- [frontend/config.js](frontend/config.js)
- [frontend/dashboard.html](frontend/dashboard.html)
- [frontend/dashboard.js](frontend/dashboard.js)
- [frontend/fines.html](frontend/fines.html)
- [frontend/fines.js](frontend/fines.js)
- [frontend/index.html](frontend/index.html)
- [frontend/issue.html](frontend/issue.html)
- [frontend/issue.js](frontend/issue.js)
- [frontend/login.css](frontend/login.css)
- [frontend/login.html](frontend/login.html)
- [frontend/members.html](frontend/members.html)
- [frontend/members.js](frontend/members.js)
- [frontend/register.html](frontend/register.html)
- [frontend/seats.html](frontend/seats.html)
- [frontend/seats.js](frontend/seats.js)
- [frontend/style.css](frontend/style.css)
- [frontend/vercel.json](frontend/vercel.json)

## New files (45)

- [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md)
- [backend/models/Notice.js](backend/models/Notice.js)
- [backend/models/Operations.js](backend/models/Operations.js)
- [backend/models/Request.js](backend/models/Request.js)
- [backend/models/Transaction.js](backend/models/Transaction.js)
- [backend/routes/account.js](backend/routes/account.js)
- [backend/routes/admin.js](backend/routes/admin.js)
- [backend/routes/cron.js](backend/routes/cron.js)
- [backend/routes/finance.js](backend/routes/finance.js)
- [backend/routes/notifications.js](backend/routes/notifications.js)
- [backend/routes/reports.js](backend/routes/reports.js)
- [backend/routes/student.js](backend/routes/student.js)
- [backend/scripts/first-admin.js](backend/scripts/first-admin.js)
- [backend/scripts/migrate.js](backend/scripts/migrate.js)
- [backend/services/accounts.js](backend/services/accounts.js)
- [backend/services/common.js](backend/services/common.js)
- [backend/services/dates.js](backend/services/dates.js)
- [backend/services/delivery.js](backend/services/delivery.js)
- [backend/services/inventory.js](backend/services/inventory.js)
- [backend/services/loans.js](backend/services/loans.js)
- [backend/services/money.js](backend/services/money.js)
- [backend/services/reminders.js](backend/services/reminders.js)
- [backend/services/seats.js](backend/services/seats.js)
- [backend/services/summary.js](backend/services/summary.js)
- [backend/test/api.test.js](backend/test/api.test.js)
- [backend/test/browser.cjs](backend/test/browser.cjs)
- [backend/test/isolated.js](backend/test/isolated.js)
- [backend/test/operations.test.js](backend/test/operations.test.js)
- [backend/test/policy.test.js](backend/test/policy.test.js)
- [backend/test/seats.test.js](backend/test/seats.test.js)
- [frontend/build.js](frontend/build.js)
- [frontend/finance.html](frontend/finance.html)
- [frontend/finance.js](frontend/finance.js)
- [frontend/login.js](frontend/login.js)
- [frontend/package-lock.json](frontend/package-lock.json)
- [frontend/package.json](frontend/package.json)
- [frontend/profile.js](frontend/profile.js)
- [frontend/reports.js](frontend/reports.js)
- [frontend/serve.js](frontend/serve.js)
- [frontend/settings.html](frontend/settings.html)
- [frontend/settings.js](frontend/settings.js)
- [frontend/shell.js](frontend/shell.js)
- [frontend/student.html](frontend/student.html)
- [frontend/student.js](frontend/student.js)
- [frontend/tools.js](frontend/tools.js)
