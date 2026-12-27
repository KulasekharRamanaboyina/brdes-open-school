# BRDES | Moving to Render and Supabase

The existing Windows installation continues to work. This release adds a separate cloud start command. Keep the existing .env unchanged. Never send passwords, keys or student files through chat or GitHub.

## What changes

One Render web service runs the same Node.js app. On startup it reconstructs a temporary SQLite database from Supabase PostgreSQL. The database, photos, uploaded documents and issued PDFs are stored together as encrypted blocks in a dedicated schema. The server confirms changes with PostgreSQL before returning API success. A stale copy refuses writes. On a storage failure the service stops accepting changes and restarts. Check the record after reconnecting before retrying a payment.

Use **one instance per school**. Requests are serialized and writes scan the working database. This is intended for a small school. Large uploads, many simultaneous users and cold starts can slow it down. Review the region, privacy obligations and provider access controls before moving Aadhaar data. Use sample records for the first rehearsal.

## Prepare

1. Use Node 24.16 or newer and run `npm ci --omit=dev` in the extracted project. For local tests install dev dependencies with `npm ci` and run `npm test` on Windows with Chrome.
2. Create a dedicated free Supabase project. Choose the nearest appropriate region. The included Render Blueprint selects Singapore. Change that setting if necessary. Review data residency before proceeding.
3. Run `node cloud/config.js` once. It creates a separate, ignored private/cloud.env and refuses to replace it. Secure this file and save its generated BRDES_CLOUD_KEY separately in a password manager. Losing it can make all cloud snapshots unreadable.
4. In a private editor set SUPABASE_DB_URL to the PostgreSQL **Session pooler** URI from Supabase Connect, port 5432. URL-encode special characters in the password. Use no query string. TLS verification is required. If your provider requires a separate root, set SUPABASE_CA to its PEM certificate with literal \n line breaks locally and in Render. Do not disable verification.
5. Set BACKUP_KEY_FILE to the absolute path of the key used to encrypt the Windows backup. Use forward slashes. Keep this key offline and separate from the archive. It stays on your PC.
6. Upload only the release source to a Git branch Render can read. Include the supplied signed app using `git add -f dist/BRDES.apk` from the extracted release. Check staged files before pushing. The build checks for this download. Never commit local settings, backups, student data or signing keys.

## Move the school

Use a separate test project for rehearsal. Import refuses to overwrite an existing cloud school. Before the real move, change any shared or weak administrator password, pause data entry, create a fresh encrypted backup in the admin dashboard and stop the old service. Keep the archive and a record of the current DNS settings. Do not run two live copies.

Replace ARCHIVE.brdes below with the path of that backup. Run from the project root.

```powershell
node --env-file=private/cloud.env cloud/tool.js import "ARCHIVE.brdes" --move-queue
node --env-file=private/cloud.env cloud/tool.js list
```

Import verifies the archive, documents and admin account. Everyone must sign in again and old reset links expire. Use --move-queue only on a single planned transfer after the old sender has stopped. Omit it for recovery or rehearsal to skip old pending messages. Review any messages already marked Sending with your provider before resending.

## Start online

1. In Render create a Blueprint from the prepared branch and render.yaml. Confirm the Free plan and one instance. Enter SUPABASE_DB_URL and BRDES_CLOUD_KEY privately in Render. Leave PUBLIC_URL unset at first. Render supplies the initial HTTPS address. Automatic deploys are off.
2. Check /healthz returns 200. Sign in at the Render address, compare student counts and payment totals, download a receipt, open a document, test a student login and download /school.apk. Restart the service and repeat. Test a sample write in rehearsal. Avoid live edits until the final switch.
3. Add brdes.crowndate.com as a custom domain in Render. Replace the old Cloudflare tunnel DNS record with Render's indicated CNAME, initially DNS only. Wait for domain and HTTPS verification. Set PUBLIC_URL to https://brdes.crowndate.com and redeploy. The app accepts only the configured origin. Check both roles and the Android app with the PC off.
4. Enable Cron and pg_net in Supabase. In Vault create brdes_origin with the exact public HTTPS origin without a trailing slash and brdes_job_token with Render's generated BRDES_JOB_TOKEN. Run cloud/cron.sql in the SQL editor. Verify a scheduled response returns 204 in net._http_response. Update Vault if the domain or token changes.
5. In-app reminders work without a paid messaging provider. For emailed links configure RESEND_API_KEY and MAIL_FROM with a verified sender. For optional external messages set the existing Twilio settings from the deployment guide and enable NOTIFICATIONS_LIVE=yes only after verifying opt-ins, costs and queue contents. External messaging can cost money. College feeds remain simulated.

## Backups and recovery

Maintenance checks every minute while awake and hourly from 7 am to 7 pm India time via Cron. Sleeping services may delay reminders. A daily check creates a snapshot after 24 hours. Manual and automatic snapshots share a 14-snapshot limit. These share the same Supabase project. Keep independent encrypted exports elsewhere.

```powershell
node --env-file=private/cloud.env cloud/tool.js list
node --env-file=private/cloud.env cloud/tool.js export 0 "NEW_EXPORT_FOLDER"
node --env-file=private/cloud.env backup.js restore "EXPORTED_ARCHIVE.brdes" "NEW_RESTORE_FOLDER"
```

Use a new folder each time. Replace 0 with a listed timestamp for an older snapshot. Protect the restored folder as it contains readable data. To recover in the cloud, import the exported archive into a clean project and reconfigure Render and Cron. Before any cloud edits, rollback can restore the old DNS record and Windows service. After edits, stop cloud writes and export the latest state first. Restore it locally and point DB and DOCUMENT_KEY_FILE at the restored files before restarting Windows. Never overwrite the only working copy.

## Free plan limits

Render Free sleeps after 15 idle minutes and uses temporary disk. Supabase Free currently lists 500 MB of database space and can pause inactive projects. Track usage including files, snapshot history, database overhead and transfers. Export often and plan more capacity before reaching limits. Free plans do not guarantee uptime or instant reminders.

[Render Free](https://render.com/docs/free) · [Blueprints](https://render.com/docs/blueprint-spec) · [Supabase limits](https://supabase.com/pricing) · [Database connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Scheduled requests](https://supabase.com/docs/guides/functions/schedule-functions)
