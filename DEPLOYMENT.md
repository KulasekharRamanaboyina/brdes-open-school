# BRDES deployment and recovery

## Current installation

The portal remains local at http://localhost:3000. Start School.cmd launches it on Windows. Production setup is separate. Node 24 and SQLite run the application. The student Results page now shows aggregated marks by semester. Expand a term and tap any subject for the exam details. Percentages use total earned marks divided by total possible marks. Pending results and superseded attempts are excluded.

## Deploy a new installation

1. Choose a Linux host with persistent disk, Docker Engine and Compose. Point a dedicated domain to the host. Open inbound TCP 80 and 443 for Caddy. Keep the internal portal port private. The production app trusts one proxy.
2. Copy the release contents to a private server directory. Exclude any existing private directory, local .env file and keys. Check the included Docker build allowlist in .dockerignore. Start from the files distributed with this release. Existing student data is not included.
3. Create a restricted .env file beside compose.yaml. Set SCHOOL_DOMAIN to the hostname without a scheme, ADMIN_PHONE to the coordinator's ten-digit number, and optionally ADMIN_EMAIL and SMTP_URL. Protect .env with mode 600. Leave NOTIFICATIONS_LIVE disabled until approved. Configure optional delivery as described in README.md.
4. Run the following commands on the server. Check logs for startup errors. The Caddy configuration uses [automatic HTTPS](https://caddyserver.com/docs/automatic-https) with a persistent certificate volume.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail 40 https portal
```

5. Retrieve the initial credentials in a private terminal with `docker compose exec portal cat private/admin.txt`. Sign in over the real HTTPS URL, change the password immediately, then remove the obsolete bootstrap file securely. Never share the bootstrap file or include it in support logs.
6. Verify HTTP redirects to HTTPS and a trusted certificate is presented. Check student login, data isolation, secure downloads, invitation/reset links, announcements, backups and APK connectivity before real use. The application rejects non-HTTPS forwarded requests, mismatched hosts and cross-origin POSTs in production. Do not publish port 3000. Avoid logging reset links or session headers.
7. Check the privacy audit and complete a recovery drill before importing real records. Use a single portal replica with persistent volumes. Keep the school, snapshots, recovery and Caddy volumes across upgrades. Avoid commands that remove volumes.

The Compose YAML and application proxy checks were tested locally. Docker, live DNS and public certificate issuance remain unverified.

## Backups

The server creates the first snapshot on startup and checks hourly for one at least 24 hours old. It retains the latest 14 snapshots, including manual ones. Admins use **My account → Backups** to see the last backup and create one immediately. Inspect the server logs if backup status reports failure. Automatic jobs require the server to be running.

Local archives are in private/backups and the independent 32-byte recovery key is private/backup.key. In Compose, these are /app/backups and /app/recovery/backup.key. Every archive includes the SQLite snapshot and its document encryption key inside authenticated encryption. Keep an off-site copy of encrypted archives and escrow the recovery key separately. Losing the key makes the archives unrecoverable. Never distribute either with the application. A backup on the same drive does not protect against drive loss.

## Recovery drill or rollback

Restore on a trusted machine using the matching application version and Node 24. The destination must be a new directory outside public. Set BACKUP_KEY_FILE in the shell when the recovery key is elsewhere.

```powershell
$archive = Get-ChildItem -LiteralPath private/backups -Filter '*.brdes' | Sort-Object Name -Descending | Select-Object -First 1
node backup.js restore $archive.FullName private/recovered
```

The command authenticates the archive, checks SQLite integrity and foreign keys, verifies every encrypted document, clears sessions and password-reset links, and skips queued or in-flight outbound messages. Existing destinations are refused. It leaves school.db and documents.key together in the new directory. Check records against an independent source before resuming service. Review removals made since the snapshot and purge any reintroduced sensitive documents before users reconnect.

For local cutover stop the portal, preserve the current database and key, then configure the following relative paths in the private .env file beside server.js. Start School.cmd again and create a fresh backup. Keep the old pair intact until verified. Revert the settings with the server stopped if rollback is needed.

```ini
DB=private/recovered/school.db
DOCUMENT_KEY_FILE=private/recovered/documents.key
```

For Compose, stop the portal before restoring. Use `docker compose run --rm --no-deps portal node backup.js restore /app/backups/ARCHIVE.brdes /app/private/recovered` with the exact archive name. Set DB and DOCUMENT_KEY_FILE under portal.environment in compose.yaml to the matching absolute paths inside /app/private/recovered and recreate the portal. Back up the previous volume before cutover. If migrating from local storage, securely stage the archive and its matching recovery key on the target first. Do not mix key sets.
