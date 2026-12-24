# PeshPlan backend

The schema-only migration captures the two tables, daily view, revision and normalization triggers, access policies and quota routine observed on 24 December 2026. The development owner UUID is synthetic. The live database already records five migrations from 3–4 December 2026. Apply the baseline to new disposable databases only. For an existing project, compare the catalog and migration history and review the rollout separately before linking or applying any migration.

## Local replay

Install Supabase CLI 3.8 and a Docker-compatible runtime. From the repository root run `supabase start`, `supabase db reset`, then `supabase test db`. These CLI 3.8 commands target the local stack by default. Confirm the target before resetting. The seed inserts a synthetic Auth user and daybook state. The frontend has an independent, credential-free fixture service via `npm run dev`.

The two function sources came from the hosted assistant v13 and receipt v1. Set `PESHPLAN_OWNER_ID` and `PESHPLAN_ALLOWED_ORIGIN` per isolated deployment. The local origin defaults to `http://127.0.0.1:8000`. Keep `OPENAI_API_KEY` and privileged Supabase settings in the platform's secret store. For local tests use the fixture service and keep external provider calls disabled. Record any frontend protocol changes alongside Edge Function deployment and exercise an older cached client before an approved rollout.

## Production backup and recovery

Before a production schema change, confirm available dashboard backups and record the latest successful backup, retention, and the agreed maximum data loss and recovery time in a private runbook. If no managed backup is available, use an approved private destination and an export credential before scheduling one. Use a separate project-scoped read-only connection for ordinary inspection. The PostgreSQL export connection is reserved for the backup job.

### Create an encrypted logical snapshot

1. Install the Postgres client tools matching the database's major version and [age](https://github.com/FiloSottile/age). Generate an age identity in an access-restricted location. Keep the private key with the owner and use only its public recipient for scheduled jobs.
2. Configure a libpq service in a private service file referenced by `PGSERVICEFILE`. Use TLS with certificate verification for the production service, a scoped export role, and a protected password file or credential mechanism. Confirm the role can read the complete intended `public` and `auth` data. Do not place passwords on the command line. Keep the service file, credentials and destination outside the repository.
3. Run `node tools/encrypted-backup.cjs <service-name> <age-public-key> <existing-private-directory>`. The utility streams a custom-format `pg_dump` through age and only publishes the encrypted file after both steps succeed. The snapshot includes Auth data and must be treated as private. Check the exit status and verify the encrypted archive before scheduling or deleting any older copy.
4. Keep at least one separately recoverable copy and verify periodic restore drills. Keep verified migration sources, the function sources, and the procedure for restoring server-side secrets alongside the recovery plan. Supabase Storage objects require their own backup if added later. [Supabase backups](https://supabase.com/docs/guides/platform/backups)

### Rehearse and restore

Use a disposable local database with a synthetic backup first. Verify that age can decrypt the archive and that `pg_restore --list` shows the expected schema. Restore into a fresh isolated target with `pg_restore --exit-on-error` and the matching PostgreSQL version. Use a reviewed `--use-list` file to skip creating schemas already present in the target, including `public`. A fresh Supabase stack already has a managed Auth schema. Select compatible data from the archive without replacing the managed schema. Confirm the target Auth identities exist before restoring rows that reference them. Keep production identities and unredacted data out of developer databases.

Verify a restored synthetic owner can read their state, revision checks still reject stale updates, the daily view works and quota is enforced. Record the archive date, restore duration, test result and any excluded resources. For a real incident, separately review the managed backup or logical recovery procedure and obtain approval before restoring the production target.
