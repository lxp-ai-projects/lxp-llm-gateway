# PR 34 release checks and opt-in smoke plan

## Before and after

At `f39fddf` admission used a per-tenant advisory lock and polling used a job row lock. Submission telemetry could overwrite completion counters and an immediate result could appear complete before download. The provider ID commits before submission telemetry. A telemetry failure logs a request ID for operator reconciliation. Immediate and polled results use the same tenant and user scoped lock, asset writes and completion accounting. The filesystem is external to PostgreSQL. After a transaction error, the gateway checks committed asset references under the job lock before removing files created exclusively by that attempt. A crash between writing bytes and committing a row can leave unreferenced files. Monitor disk usage. Before comparing files or deleting any candidate orphans, stop all media writers and wait for every in-flight transaction to finish. Keep writers stopped throughout reconciliation and cleanup. Compare files against committed storage keys and preserve any file whose ownership is uncertain.

The SDK validates all addresses, pins the HTTPS socket lookup to those addresses and revalidates redirects for gateway downloads of public image references and xAI and Google video artifacts. Untrusted HTTP responses have bounded reads. xAI downloads carry no provider authentication. An input URL passed through to a remote provider is fetched by that provider. The gateway cannot control that provider's DNS resolver or redirects.

## Deployment gates

- Use a dedicated PostgreSQL runtime role separate from migrations and the bootstrap owner. The base VPS Compose example shares the bootstrap credentials. For the gateway, use the [production override](../../infra/compose/docker-compose.media-security.yml) with a separately provisioned runtime role, or equivalent deployment settings. Verify access to all required application tables and sequences and deny superuser, ownership and BYPASSRLS. Review admin API privileges separately. Check `SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user` through the runtime connection. Check the media and telemetry policies, role membership, database pool and transaction-local context on staging.
- Follow the [offline media migration and recovery runbook](gateway-media-migration.md) before replacing an existing VPS container. Require independent backups, an exact offline comparison and authenticated reads of every gateway-managed asset after replacement. A single-host volume does not replicate across hosts.
- Enforce egress at the host or network perimeter. The override names the Compose bridge `br-lxp-vps`. Review the [Linux nftables example](../../infra/compose/media-egress.nft.example) with the actual bridge, local routes, site-specific public internal ranges, IPv6, metadata destinations and any NAT rules. This example restricts HTTPS to non-private networks and blocks metadata. It is not a complete network firewall. Preserve required database, cache, DNS and service connectivity. On Linux validate syntax with `nft -c -f infra/compose/media-egress.nft.example`, install through the host firewall manager and verify deny counters with operator-owned test destinations. Check both host and forwarded traffic, including restart behavior. No rules are applied by Compose. A green SDK test cannot establish deployment enforcement.
- Inventory existing `tenant_model_access_rules.max_resolution` values against `parseMediaResolution` before rollout. Review invalid values with the tenant administrator. Keep unknown dimensions denied under caps. Do not infer source dimensions from client claims.
- Roll back the application and SDK together, keeping the volume, database, egress policy and credential boundaries intact. No schema migration is introduced. Preserve pending jobs and reconcile missing provider identifiers manually. Never automatically resubmit a chargeable request.

## Regression checks

Run `pnpm --filter @lxp/gateway-api test:postgres` with Docker and the workspace dependencies built. It creates a temporary loopback PostgreSQL 17.9 container and a temporary media directory. It runs seven gateway migrations for media and telemetry, using minimal prerequisite policy tables and a separate runtime login. It exercises real database locks and storage, concurrent idempotency, pooled connections, a fresh service after reconnect, tenant denial and completion accounting. Provider, identity and policy dependencies are fixtures. This does not exercise the full migration chain or deployed identity system.

## Optional live xAI matrix

Disabled in CI. Obtain explicit owner approval for the model IDs, tenant, credentials, media fixtures and spend ceiling first. Use only a dedicated test tenant and non-sensitive synthetic media. Discover with the selected credential. Stop on a missing model, unexpected charge, ambiguous acceptance or unexpected result. Do not retry a POST with a fresh key.

| Model | One authorized request | Verify |
| --- | --- | --- |
| 1.5 Lite | 2 s text, 480p, silent | One submission, provider ID, poll through completion, authorized MP4 retrieval |
| 1.5 | 2 s single image, 1080p, omit aspect | Source aspect, native mode and returned dimensions |
| 1.5 Lite | 2 s single image, 1080p, omit aspect | Upscaled mode, no model substitution |
| 1.5 | 3 s, 720p, two references and one preset voice | Reference mapping, generated audio and one completion record |

For each job compare the requested ID, provider-reported version and duration, usage row, file checksum and tenant isolation. Reopen one pending job after a restart. Treat provider cost as unknown unless the provider reports it. Legacy editing and extension remain fixture-tested only.

## CodeRabbit reconciliation

- Tenant-scoped diagnostic state, credential query refresh and configuration-save instructions are addressed. General discovery now applies the relevant media policy and carries credential scope through the OpenAI facade as well. Invalid modality arrays fail refresh. Listing visibility remains advisory.
- Cap parsing is shared between admin writes and gateway checks. Missing resolution is tested independently. Source-sized masks and legacy video edits under caps remain deliberately unavailable when trustworthy dimensions or duration are absent. Source inspection would require a separate trusted media inspection workflow.
- Cloud Storage outputs now survive in the scoped image job's `providerMetadata.storageOutputs` with index, URI and MIME type. History `images` remains reserved for gateway assets. Prefix case, inline limits, token ranges, native listing documentation and disabled-provider errors are addressed. The inline-only image form and credential-scoped discovery fixes already existed at the reviewed head.
- Video validation checks counts before DNS, and the lab restricts multi-image resolution and legacy duration. Single-image aspect handling was already present. Body timeouts, long Retry-After, replayed rejection, immediate and delayed completion accounting and oversized output transitions have regression checks. Provider source validation of media duration and codec is still required.
