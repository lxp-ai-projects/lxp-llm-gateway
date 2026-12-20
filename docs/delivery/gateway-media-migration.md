# Gateway media migration and recovery

**Hold deployment of PR #34 on existing installations.** A new mount hides the old directory. Compose replacement can destroy the old writable layer. Do not run `up`, `down`, `rm`, pruning, volume removal or a deployment job before offline verification and independent backup. This document grants no permission to change production.

## Continuation checklist

- Start from the existing Compose project and inspect its gateway container, storage setting, working directory and mounts. Keep the original container and all source files intact.
- Inventory the source and reconcile PostgreSQL records in a read-only dry run. Videos use tenant-relative filesystem keys. Images in `image_assets` are data URLs in PostgreSQL. External Cloud Storage objects remain under their existing lifecycle.
- Rehearse with disposable Docker and PostgreSQL fixtures. Require owner approval and a maintenance window before any production operation.
- Block ingress, drain jobs, suspend deployments and stop all writers. Back up the full database and media tree privately. Keep an encrypted independent copy.
- Verify source, backup and destination counts, sizes, SHA-256 hashes, ownership, modes, IDs and keys before authorizing replacement. Preserve the backup and original data on every failure.
- Keep traffic closed until each existing asset passes its authenticated content check after replacement. Record any missing authorization as a blocker. Restore to a fresh volume if required.

Repository changes and fixture results are separate from production sign-off. No production migration has been performed.

## Supported topology and preparation

Use Python 3.10+ and the local Docker CLI on the Linux VPS with `DOCKER_HOST` unset. Run from the reviewed repository checkout as a trusted Docker operator. The tool expects one Compose `gateway-api` and one local `postgres` in the same project, the existing gateway schema, and the standard gateway image with `sh`, `sleep` and `tar`. It uses the PostgreSQL container's bootstrap account for backup and inventory. That account must already be authorized to read all rows. Keep the restricted runtime role and RLS policies unchanged.

The tool resolves `GATEWAY_MEDIA_STORAGE_DIR` against the container working directory or uses `tmp/gateway-media` there. On the shipped runtime this defaults to `/app/tmp/gateway-media`. Confirm the path against the historical deployment, especially if the entrypoint changes directory or several past directories exist. Inspect only the relevant mounts. Avoid printing the full container configuration with credentials.

Supported trees contain ordinary directories and files with POSIX UID, GID and permission bits. Links, special files, special modes, nested mounts, unsafe paths, a missing directory or conflicting destination stop the operation. Docker archive copying cannot guarantee ACLs, extended attributes or SELinux labels. Inventory these separately before proceeding and require a site-specific migration if used. A missing directory requires investigation even if no video rows exist. Do not create an empty directory to bypass this check. An already mounted persistent volume needs separate inspection before deciding whether any migration is needed.

Allocate space for the complete uncompressed media archive, the database dump, destination, restore rehearsal and independent backup. Use an encrypted, root-only backup filesystem outside the checkout, Docker data root and all source mounts. Keep the manifest private. It contains tenant IDs, user IDs, asset IDs, relative keys and hashes. The database dump contains sensitive data. Protect the existing encryption keys, role definitions and deployment configuration separately.

### 1. Rehearse and inventory

These commands are examples for an approved maintenance plan. The automated Docker test creates and cleans up unique disposable fixtures. Run it on a development machine with local `node:22-alpine` and `postgres:17.9-alpine` images. The test uses synthetic HTTP authorization and a minimal database schema.

```bash
python3 -B scripts/test_migrate_gateway_media.py
LXP_MEDIA_DOCKER_TEST=1 python3 -B scripts/test_migrate_gateway_media.py
```

After owner approval on the target host, set the actual project from `docker compose ls`. Use the same project on every command. The default destination for the VPS is `lxp-llm-gateway-vps_gateway_media`. The dry run streams the source in memory, reads PostgreSQL, and creates no files, containers or volumes. A live inventory can race writes and cannot authorize cutover.

```bash
set -euo pipefail
umask 077
project=lxp-llm-gateway-vps
volume="${project}_gateway_media"
backup="/mnt/encrypted-backups/gateway-media-$(date -u +%Y%m%dT%H%M%SZ)"
media() { python3 -B scripts/migrate_gateway_media.py "$@" --project "$project" --volume "$volume" --backup "$backup"; }
media dry-run
```

Reconcile totals against known tenant assets. Validate the database, host, filesystem, Docker context and project independently. The tool preserves unreferenced files too. It compares video byte sizes and hashes where recorded, hashes every file regardless, hashes decoded image bytes, and fingerprints external output references in image job metadata. It never downloads external objects or changes their authorization.

### 2. Freeze writes and copy

Close public and internal ingress, block new jobs and polls, drain outstanding ingestion, and suspend CI deployments, auto-healing, scheduled tasks and all other writers including host access to bind mounts. Maintain exclusive operator control until verification finishes. Keep PostgreSQL running. Record the original container ID, image digest, environment source, mounts and prior Compose revisions privately. Stop only the original gateway, using the full ID checked against the inventory. Abort if it would be auto-removed, restarts automatically, or cannot drain safely.

```bash
original=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=gateway-api)
test "$(docker inspect -f '{{.HostConfig.AutoRemove}}' "$original")" = false
docker stop --timeout 120 "$original"
media apply
```

`apply` requires the gateway to be stopped. It checks for replicas, shared source mounts and attached destinations. It holds PostgreSQL SHARE locks on the media and image asset tables and image jobs. The copy helper has a project-exclusive name, no network and a read-only root filesystem. These checks supplement the operational freeze. They cannot stop a privileged operator from starting a new writer.

The first run creates the specified new backup directory with `media.tar`, `postgres.dump` and `manifest.json`. Record the printed manifest SHA-256 in the protected change record. The tool checks both archive hashes, compares the backup inventory to the original and streams the dump through `pg_restore` before creating or writing the target. It checks the original and PostgreSQL again and compares every destination path, size, SHA-256, UID, GID and mode. No database DML, container replacement or source cleanup is performed.

Require exit code zero and **Offline verification passed**. Copy the complete backup to independent encrypted storage and verify its contents using the separately recorded digest. Rehearse restoring the database into an isolated, empty database with the correct roles and keys. A readable dump alone does not establish recoverability.

```bash
read -r -p 'Recorded manifest SHA-256: ' digest
media apply --manifest-sha256 "$digest"
```

Repeat this check immediately before cutover. An identical target skips extraction. Existing backups require the recorded digest. Incomplete backups, changed sources, missing references, unexpected file ownership and partial targets must remain intact for investigation. Use a new backup directory for a new snapshot and a fresh project-scoped destination such as `${project}_gateway_media_retry1` for a partial copy. Never force an overwrite. After interruption, inspect any leftover `${project}-media-copy-lock` helper and stop only that confirmed helper after ensuring the operator process has exited.

### 3. Cut over only after independent review

Require explicit owner approval, two verified backup copies, a successful restore rehearsal, an unchanged offline comparison and the other [PR release gates](pr34-video-release.md). Keep maintenance mode enabled. Replacement removes the old writable layer. Retain the original media archive, source mounts, original image and backups. Never prune them as part of migration.

Persist `LXP_GATEWAY_MEDIA_VOLUME` with the exact verified name in the protected deployment environment. Include the external-volume override on **every** future Compose invocation. Missing external volumes must fail deployment. Keep the existing security, network and runtime-role overrides. The example assumes the security override is already installed and the release image has been built and reviewed independently. Do not change the database, network or the rest of the stack during this step.

```bash
export LXP_GATEWAY_MEDIA_VOLUME="$volume"
stack() {
  docker compose -p "$project" --env-file .env.lxp-gateway.vps \
    -f infra/compose/docker-compose.vps.yml \
    -f infra/compose/docker-compose.media-security.yml \
    -f infra/compose/docker-compose.media-migration.yml "$@"
}
stack config --quiet
docker volume inspect --format '{{.Name}}' "$volume"
# Owner-approved cutover only, after all gates above
stack up -d --no-deps --no-build --wait gateway-api
```

### 4. Authenticate and verify before reopening

Use short-lived access tokens already authorized for each asset owner's active tenant. Obtain consent through the normal identity workflow. Do not impersonate users, bypass RLS, issue global credentials or store tokens with backups. Feed a JSON object on stdin mapping each `tenant-uuid/user-uuid` from the manifest to the corresponding bearer token without the Bearer prefix. Use a protected secret stream, or a private temporary file on memory-backed storage managed by the operator. Disable tracing. Never put tokens on the command line.

```bash
media verify --manifest-sha256 "$digest" < /run/private/gateway-owner-tokens.json
```

This requires a different running container exclusively mounting the expected volume at the configured path, the original database inventory and the exact original filesystem tree. The script uses the inspected loopback-only port for these GETs, rejects redirects and verifies HTTP 200, recorded MIME type where available, size and SHA-256 of each response.

- `/api/v1/videos/assets/{assetId}/content`
- `/api/v1/images/assets/{assetId}/content`

Verify the reported response count equals all image and video rows. Missing or expired authorization, denied requests and mismatches block sign-off. Coordinate owner-assisted checks if credentials cannot be centralized. Separately check access denial from an authorized test account in a different tenant, without logging any content. No provider generation or resubmission is needed. External storage references require their own authorized storage checks. Record counts, checksums, tested revision, volume, backup location, restore evidence and approvals privately. Release the maintenance freeze only after all gates pass.

## Rollback and restoration

1. **Before replacement**, stop on any discrepancy and preserve both copies. Confirm the original ID, source and unchanged database. With operator approval, use `docker start "$original"` to resume the untouched service. Check existing authorized reads before reopening. Do not use Compose replacement for this rollback.
2. **After replacement, before reopening**, keep traffic blocked. Stop the replacement and any additional writers. If the verified volume and database are intact, run the previously recorded compatible gateway image against that same external volume with `GATEWAY_MEDIA_STORAGE_DIR=/app/tmp/gateway-media` and the same tenant controls. Ensure the previous Compose revision includes this mount. Repeat verification.
3. **For damaged media**, retain the damaged volume. Use the original protected backup and digest, the same project and database, and a new empty volume. This command requires a stopped gateway and an unchanged asset ledger. It verifies the archives, restores only the filesystem, and compares every entry. It never restores PostgreSQL automatically.

```bash
volume="${project}_gateway_media_recovery1"
media restore --manifest-sha256 "$digest"
export LXP_GATEWAY_MEDIA_VOLUME="$volume"
```

Persist the recovered name in deployment configuration. Repeat the independent review, approved cutover and authenticated verification. A changed database blocks restoration until reconciled.

4. **If PostgreSQL needs recovery**, preserve its current state first. A DBA should provision a separate empty database on a compatible isolated PostgreSQL instance with the original roles and extensions. With an approved service connection, run `pg_restore --exit-on-error --single-transaction --dbname=isolated_rehearsal "$backup/postgres.dump"`. Check role ownership, forced RLS, encryption keys, asset IDs, keys, content hashes and image job references there before any separately authorized switch. Never restore over a live database. The CLI expects the local Compose database for its comparisons.
5. **If writes resumed**, keep the new data. Freeze again, take fresh backups and reconcile post-cutover assets and jobs before any rollback. An older snapshot alone can lose newer work. Do not automatically resubmit pending jobs.

## Handoff

**Production readiness remains BLOCKED.** PR #34 on `feature/provider-token-improvement` includes the migration CLI, disposable tests and external volume override alongside this runbook. Use `git log -1 --format=%H -- scripts/migrate_gateway_media.py` to identify the tooling revision in the checkout. The existing provider checks at `3b19ce1` predate this change.

Local validation passed all four migration tests, including the Docker and PostgreSQL 17.9 rehearsal. The rehearsal verified the write barrier, dump restoration, repeat copy, recovery volume and rejection of changed keys, corrupt archives and incorrect HTTP content. The separate gateway PostgreSQL regression passed one of one. Compose rejected an unset volume name and accepted the recovery configuration. HTTP authorization in the rehearsal used a fixture. Actual owner access remains unverified.

Resume with owner approval for the inventory and maintenance window. Keep the [runtime role and egress checks](pr34-video-release.md) open alongside the backup, restore, cutover and authenticated read gates above.

The repository procedure is a preparation step. Production source location, owner approval, backup digests, tenant access checks and deployment sign-off remain environment-specific. Resume at the first gate without recorded evidence. A passing disposable rehearsal does not authorize production execution.
