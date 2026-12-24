# Aadhaar document privacy review

Scope covers the local portal, SQLite database, file endpoints, role checks, review workflow, retention and packaged release. This is an application-level review and test record. Legal eligibility, organisational compliance and independent penetration testing remain outside its scope.

## Controls verified or added

- The upload form requests a masked copy showing only the last four digits and requires explicit student confirmation. No dedicated field collects the full number. See [UIDAI online services](https://www.uidai.gov.in/en/aadhaar-online-services).
- The server accepts PDF, PNG and JPEG signatures up to 5 MiB. A PDF text heuristic flags likely exposed numbers. It can miss embedded images, compressed content and unusual formatting, and may flag unrelated numbers. File signatures and number matching do not establish document authenticity.
- A coordinator must confirm visual masking before approval. Review notes reject simple full-number patterns. Students can remove or replace their own files. Administrators can remove an unsafe Aadhaar copy after confirmation. Replacements reset review, and removal by an administrator checks the document version.
- Authenticated reads enforce student ownership or administrator access. Suspended, discontinued and expired accounts are denied. Successful document reads, uploads, replacements, reviews and removals are logged using internal identifiers. Download responses disable caching and restrict cross-origin access. The server serves PDFs as attachments.
- Document bodies use AES-256-GCM with student and document type bound to the ciphertext. Startup checks key consistency and refuses to silently create a replacement key when encrypted files exist. SQLite secure deletion is enabled. Restored documents are authenticated before use. The database still contains readable profile data and metadata.
- The release excludes private storage, .env, keys, credentials and student data. Automated tests cover role isolation, masking approval, removal permissions, session cleanup, archive rotation, authenticated restore and tamper rejection.

## Outstanding actions before real student onboarding

1. Confirm with the organisation's privacy lead that Aadhaar collection is necessary and permitted for this admission workflow. Establish a documented purpose, alternative identity evidence, notice, consent and age-specific process. If collection is unnecessary, remove it from the admission and completion criteria.
2. Require coordinators to inspect the entire document, including QR codes and embedded information, before accepting it. Do not enter identity numbers in messages, remarks, filenames or support cases. Remove exposed copies immediately and follow the incident process. No OCR or malware scanner is included.
3. The local private directory and backup key inherit read access for the Windows CodexSandboxUsers group. Restrict access to the intended service identity and authorised recovery operators on a dedicated host. Use encrypted disks. Review the existing legacy database copy and bootstrap credential file under private. They were left intact. Rotate any reused or shared credentials.
4. Keep recovery keys separate from archives and secure the database and document key independently. Snapshot creation briefly uses a private plaintext SQLite copy. Inspect for abandoned snapshot directories after a crash. Configure off-site storage, inventory copies and test recovery periodically.
5. Set retention periods for live documents and rejected applications. Expiry stops account access but does not erase files. Deleted records can persist in older backups, exported copies and downloaded PDFs. Enforce a deletion process across those locations. The newest 14 on-server snapshots are retained. Apply removals again after recovery.
6. The administrator role can see all colleges. Institution filters are a convenience, not an access boundary. Use named staff accounts and narrower permissions before delegating access. Protect logs from tampering, monitor unusual access, and review production HTTPS and real Android device storage before launch.
