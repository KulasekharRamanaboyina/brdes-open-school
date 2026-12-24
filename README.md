# BRDES Open School

## From a fresh clone

Install Node.js 24, run `npm ci`, then `npm start`. The first run initializes a new local database and creates the initial credentials under `private/`. Run `npm test` with Google Chrome installed. The repository excludes live data, local credentials, the Android SDK and signed packages. See [Android build output](dist/README.md) and [deployment instructions](DEPLOYMENT.md).

## Local use on Windows

1. Double-click **Start School.cmd**. The portal runs at http://localhost:3000 and accepts connections from this PC only. Keep the server running. Node 24 is installed on this machine.
2. Open **private/admin.txt** locally. The first line is the initial administrator mobile number and the second is the initial password. Sign in and use **Change mobile number** and **Change password** under your account. The file retains only the initial credentials. Remove it after saving the new password in a password manager.
3. As admissions coordinator, choose **Add college** and enter its university and college name. Reuse the same university for affiliated colleges. Under **Students**, choose **Add student**. Choose the college from the dropdown and enter the programme. The university fills in automatically from the college record. Enter a unique 10-digit Indian mobile number. The +91 prefix is optional. Email is optional for recovery and invitations. Share the setup link privately. It expires after 24 hours and works once. The send icon generates a replacement. Changing the student's mobile number or recovery email requires a new password setup.
4. Add each required exam per student under **Exam timetable**. Edit it to record the result and marks. For a failed exam, choose **Schedule retake** so the previous attempt stays in history. Mark the retake passed to clear its backlog. Under **Fee details**, record dated payments in rupees. Important dates can apply to one student, one college or all students. Existing student records remain unassigned until edited. Each student has one current college. Changing that assignment moves the student’s records into the new college’s analytics.
5. Record the certificate receipt date on the student profile only after delivery. Access expires when at least one exam exists, every recorded exam is passed, receipt is recorded and no outstanding fees remain. No fee rows count as zero balance. Correcting those records can restore access with a fresh sign-in. Deleting a student removes their academic and document records. Transaction snapshots and activity logs are retained.
6. Use a separate private browser window to try student access. Student dashboards refresh every 30 seconds outside forms. Dates use Indian local time. Fees are recorded manually.

## Android

**dist/BRDES.apk** is signed and supports Android 8 or later. It uses the same server as the browser. It requires a connection.

For local testing start the portal, connect one trusted Android device via USB, enable USB debugging and authorize this PC. Run **Phone Preview.cmd** to install the app and forward the local port. Tap **Local USB preview**. Keep the cable connected. Run the launcher again after reconnecting. Disable USB debugging when done. Open local invitation links on the PC to set a password before signing in on the phone.

For independent use, deploy the server behind HTTPS and enter the school origin on the first screen. Clear the app's storage to change a saved server. The APK is also served at /school.apk. Keep private/release.jks and private/signing.txt backed up securely for updates. Run build.ps1 to rebuild with the local SDK.

## Server notes

Use Node 24, npm ci --omit=dev and npm start. Create a writable private directory first. Keep private and .env outside any static web root. Stop the server before backing up private/school.db. Do not share the project directory with students. Only distribute the APK.

For future hosting set PUBLIC_URL to the HTTPS origin in .env, PORT to the internal port and ADMIN_PHONE (default 9000000000) and optional ADMIN_EMAIL before the first database initialization. Set SMTP_URL and MAIL_FROM for email delivery. Without SMTP the administrator can copy links and assist with forgotten passwords. Localhost links only work on this PC or through USB forwarding. Use a reverse proxy on the same host and limit authentication requests there. Only expose the HTTPS endpoint.

Run npm test with dev dependencies and Chrome installed. The tests use an in-memory database and a temporary admin account.

## Admin analytics

The dashboard opens on live admissions. Filter by university and college to narrow the charts, student lists, fees and exams. Select **Sample data** to explore 36 fictional students across three courses. The preview is generated in the browser. It creates no login accounts and makes no database changes. **Back to live** or a page reload restores live records.

Select an amount, count or course to inspect matching records. Collection rate divides payments by billed fees. Overdue balances are unpaid fees with a due date before today in India. Exam pass rate excludes pending exams. The list awaiting certificates includes students who passed at least one exam, have no other failed or pending exams, and have no recorded certificate receipt.

## Profile pictures

Admins can open the account menu and select **Profile picture** for their own photo. For a student, upload during enrolment or open **Students**, select a student and choose **Profile picture**. Upload, replace or remove the photo and save. JPEG, PNG and WebP files up to 12 MB are accepted. The preview shows the centre crop, which is stored as a 256 × 256 JPEG in SQLite. Students can only view their own picture. Install the updated Android APK for native file selection.

## Mock college updates

In Exam timetable or Results, open Mock preview for simulated data from the selected college. Students see only their assigned college. The preview is generated locally, has no external connection and does not change actual marks, account expiry or fees. Under Sample data the summaries use fictional student exam records.

## Profile completion and admission documents

Students open My profile to update their address and birth date and submit up to 15 past certificates and one masked Aadhaar copy. Each PDF, JPEG or PNG can be up to 5 MB. The first eight Aadhaar digits must already be hidden before upload. The app asks for confirmation and does not inspect the number or mask the file. Use synthetic files when testing. Do not put identity numbers in document titles.

The checklist counts name, phone, college, admission number, course, batch, study group, date of birth, address, at least one past certificate and Aadhaar. Completion indicates submission only. It does not verify authenticity, block login, or mark the current course complete. Admins open a student record to review status and files. Use a browser to download PDF files.

File contents are encrypted in SQLite with AES-256-GCM. Keep a separate protected backup of private/documents.key alongside your database backup plan. Losing the key makes uploaded documents unreadable. Set DOCUMENT_KEY_FILE to keep this key in a protected location outside the application directory before first use. Document labels and profile fields remain readable in the database. Access is limited to the student and admin in the app. Consider access controls, consent and retention before collecting real identity documents. Removing a student deletes their linked files from the active database.

## Coordinator tools in version 1.4

Use Live admissions for these controls. Sample data is read-only and uses fictional admission and collection dates.

- **Institutions** groups colleges by university. Rename, archive or restore either level. Use the pencil on a college to change affiliation to another listed university. Archives stop new enrolments and retain history. University names exist through their affiliated colleges.
- **Import** accepts a CSV or first XLSX sheet of up to 500 students and 2 MB. Download the Excel template for exact headers and a separate list of active colleges. Keep identifiers as text. Use ISO dates (YYYY-MM-DD) and plain values. Required headers are name, phone, university, college and course. Optional headers are admissionNumber, batch, studyGroup, email and admitted. Blank admission dates default to today on import. Review errors and confirm a valid file. All rows are rechecked on submission and inserted together. Duplicate numbers, emails and admission numbers within the same college are checked. Use the student send button to share individual setup links afterwards.
- **Academics** manages semester, subject and batch names shared across institutions. These appear as suggestions on enrolment and exam forms. Renaming changes linked records. Open backlogs show failed exams and their pending retakes. Schedule retakes from a failed exam to preserve prior attempts.
- **Fee details** supports monthly instalment plans or individual fees, multiple partial payments, dates, references and payment methods. A month without the specified day uses its final date. Any rounding remainder goes to the earliest instalments. Open a fee and choose Record payment. Both roles can download numbered receipts from Transactions. Payments are manually recorded. No gateway collects money. Legacy amounts appear as undated opening balances without invented dates or receipts. Paid fee records cannot be directly deleted. Deleting an entire account retains the receipt snapshots including identifying fields.
- **Reviews** lists documents for the current institution filters. Open a student, inspect files, then approve, reject or request resubmission. Enter feedback for rejected and returned files. Replacement returns the file to Pending. Profile completion still measures submissions only.
- **Reports** exports university and college filtered Excel and PDF reports. Dashboard trends use actual admission and payment dates, with missing historical dates grouped as Undated. The all-institutions ledger includes preserved transactions after student deletion. Filtered reports use current enrolment. College performance is passed results divided by graded results. Exports contain personal and financial data and should be shared only with authorised recipients.
- **Activity** shows recent coordinator changes with actor ID and timestamp. Use Older entries for earlier pages. The log starts with this release.
- **Students** lets you change status from the student details. Suspended and Discontinued disable access immediately. Active restores eligibility. Completed is academic status only. Expired is automatic and takes precedence when the existing fees, exams and certificate conditions are met. Search by status name in Students.
- The Android wrapper now supports selecting spreadsheets and saving attachments. Device verification remains pending. Keep the database, uploads key and signing credentials out of the distribution archive.

## Student services

- On the dashboard use **Receipts** for dated payment PDFs and **Downloads** for hall tickets, marksheets and certificates. Generated semester PDFs summarise published results and are unofficial. Exams without a semester appear together as Semester unassigned.
- In **Students** select a student and choose **Tracking & downloads**. Use **Update tracking** to record application, admission and certificate stages and a note. **Publish PDF** accepts a college document up to 5 MB. Include the semester or exam in the title. Withdraw removes portal access to that file.
- Students can check tracking on the dashboard or profile. Let the student download the certificate before recording confirmed receipt under Edit student. Recording receipt can immediately expire access if all exams are passed and fees are clear. Publication alone does not confirm receipt.
- Use **Support** to send an enquiry. Coordinators reply through **Enquiries** under the current institution filters. Replies resolve the enquiry. Refresh to see new updates. This is an in-app service without SMS or email notifications.

## Notifications and communication

Students open the bell to view history, mark messages read and choose Settings. Admins use Announcements to publish to one college and see read counts. The running server checks each minute from 07:00 IST. Fees and pending exams trigger reminders 7, 3 and 1 days ahead and on the day. Unpaid fees also trigger reminders one day late and every seven days overdue. Keep the server running. Missed days are not replayed.

Optional Twilio delivery is disabled by default. Configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_SMS_FROM in the private .env file. For WhatsApp set TWILIO_WHATSAPP_FROM in international format without the whatsapp prefix and TWILIO_CONTENT_SID for an approved template using title and body variables 1 and 2. Set NOTIFICATIONS_LIVE=yes only when ready to send paid messages. Restart with npm start. Students must opt in. Dispatch runs from 07:00 to 20:00 IST. Accepted means provider acceptance only. Failed messages require manual review.

Install APK 1.5 and open bell Settings to enable Android push. This uses an ongoing foreground connection with a persistent notification. The server must remain reachable and the student session active. Re-enable after session expiry or stopping the service. Physical device testing remains pending.

## Deployment, recovery and privacy

See [Deployment and recovery](DEPLOYMENT.md) for production HTTPS, encrypted backup rotation and restore instructions. Review [Aadhaar privacy findings](PRIVACY-AUDIT.md) before using real identity documents. Student performance graphs are available in Results. Mobile number and password login remain in place.
