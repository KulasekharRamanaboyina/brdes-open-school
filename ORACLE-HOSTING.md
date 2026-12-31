# BRDES on an Oracle Always Free VM

## What is ready

The release contains the current portal and Android download, a Linux container definition, a migration helper and verification tests. It contains no student records, passwords, environment files, tunnel credentials or recovery keys. Use one server as the authoritative copy. Two separate SQLite databases will not sync.

## Set up a free host

1. Use [Oracle Free Tier](https://www.oracle.com/cloud/free/) without upgrading to a paid account. A card may be required for identity verification. Do not use trial-only resources.
2. In the home region, choose an available Always Free eligible Ubuntu image and VM.Standard.A1.Flex with 1 OCPU, 6 GB RAM and the default boot disk. Check the [current free allowances](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) and account usage. Stop if the cost is unclear. Capacity varies and idle instances can be reclaimed.
3. Assign one public IP for SSH. Restrict SSH to your own IP in the network rules. Leave port 3000 closed to the internet. Cloudflare Tunnel connects outbound. Save the generated private key securely on your PC. Never paste it or a tunnel token in chat.
4. Share only the public IP or a configured SSH alias and the local key filename with the operator performing deployment. Verify the server identity before sending any records.

## Prepare the server

Install [Docker Engine and the Compose plugin for Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Enable Docker on boot. Extract BRDES-Oracle.zip into a dedicated directory on the VM. Run these commands there.

```sh
sudo docker compose -f compose.oracle.yaml config --quiet
sudo docker compose -f compose.oracle.yaml build portal
```

The service expects an existing school database. The server refuses to initialise an empty replacement. The tunnel is a host service, separate from the portal container. Only the host can connect to 127.0.0.1:3000. Keep paid message delivery disabled. Recovery email requires separate configuration if needed.

## Move the current school

1. Schedule a short maintenance window. Confirm that admin credentials are strong and that the VM location is approved for storing student documents. Disable the Windows tunnel connector before the final snapshot to prevent new remote writes. Keep the app running locally until a final backup is complete. Retain the PC copy for rollback.
2. Use a fresh encrypted backup from the production installation in Documents. Check the snapshot time and verify restoration first. Use an authenticated SSH connection to stage the backup as school.brdes and its matching key as backup.key outside the build directory. Restrict both files to UID 1000, the container user, with a mode-700 staging directory and mode-600 files. Never add them to Git. The commands below use a staging directory named brdes-transfer in the SSH user's home.
3. Run the following commands from the deployment directory. Continue only after the restore succeeds. It checks database integrity and encrypted documents, clears old sessions and reset links, and skips pending outbound messages.

```sh
sudo docker compose -f compose.oracle.yaml run --rm -T --no-deps \
  -v "$HOME/brdes-transfer:/transfer:ro" \
  -v "$PWD/oracle-restore.cjs:/app/oracle-restore.cjs:ro" \
  portal node oracle-restore.cjs
sudo docker compose -f compose.oracle.yaml up -d --wait portal
curl -fsS -o /dev/null -w '%{http_code}\n' \
  -H 'Host: brdes.crowndate.com' -H 'X-Forwarded-Proto: https' \
  http://127.0.0.1:3000/
```

4. Expect HTTP 200. Remove the temporary staging files after checking the restore. The VM generates a separate recovery key for future backups. Escrow it separately from the snapshots. Keep off-server copies of encrypted backups. Never delete Docker volumes during an update.
5. Use the Cloudflare dashboard to install the Linux connector on the VM for the existing tunnel. Choose the matching CPU architecture. Enter the secret directly on the VM. Confirm the hostname brdes.crowndate.com routes to http://localhost:3000. Keep the Windows connector stopped and disable automatic restart of the old connector before returning the PC to normal use.
6. Verify sign-in, student isolation, payments, files, and backups at the public address. Check access from a phone using mobile data while the PC is off. Confirm the VM recovers after restart. The tunnel and VM must remain available. Free hosting does not guarantee uninterrupted service.

If cutover fails before any new writes, stop the cloud connector before reactivating the Windows one. If new records exist on the VM, preserve those records and reconcile the data before switching back.
