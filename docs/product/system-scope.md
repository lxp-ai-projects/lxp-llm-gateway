# System Scope

## Tenant-aware registration foundation

Public runtime configuration can resolve one active tenant by explicit hostname.
With multiple active tenants, an exact enabled mapping is required. This release
only exposes registration eligibility; account creation and role assignment are
out of scope.

## Goal

`lxp-llm-gateway` is a BYOK (bring your own key) platform foundation for routing LLM traffic through a consistent gateway while keeping provider integrations isolated behind a stable adapter seam.

## In Scope

The [multimodal provider workflows](../api/multimodal-providers.md) expose
discovery metadata and native image and asynchronous video generation behind
the same tenant credential and execution policies. Video Lab reads multi-image
constraints and cancellation availability from the gateway. Advanced xAI
conditioning remains API-only. See the [release checks](../delivery/pr34-video-release.md).

- LLM gateway API
- admin control-plane API
- admin web application
- shared contracts and domain packages
- provider abstraction package
- working provider integrations for NanoGPT, OpenRouter, Ollama, Groq, Google Gemini, xAI Grok, OpenAI, Anthropic Claude, Mistral, DeepSeek, Moonshot / Kimi, Augure, and Z.ai; Augure awaits credentialed QA
- user, role, and provider credential foundations
- local development infrastructure
- a Docker Compose based local quickstart foundation for beta testers and first local runs
- a separate VPS deployment foundation for production-like single-host installs
- a first local Open WebUI integration path against `gateway-api`
- foundational documentation and API contract placeholders
- incremental UI refactor work that keeps `admin-web` maintainable as feature depth increases
- Phase 2 provider-seam expansion for image generation, image editing, and provider-owned image catalogs
- asynchronous video generation and provider-owned video catalogs behind the provider seam
- normalized multimodal chat content in the shared seam for text and `image_url` blocks

## Out of Scope for Phase 1

- additional providers beyond NanoGPT, OpenRouter, Ollama, Groq, Google Gemini, xAI Grok, OpenAI, Anthropic Claude, Mistral, DeepSeek, Moonshot / Kimi, Augure, and Z.ai
- billing and analytics
- quota enforcement
- policy engines
- event-driven workers
- advanced dashboards

## Phase 1 Success Criteria

- the monorepo structure is in place
- the apps and packages are operational, not placeholders
- the core architecture boundaries are documented
- the provider seam is explicit
- NanoGPT, OpenRouter, Ollama, Groq, Google Gemini, xAI Grok, OpenAI, Anthropic Claude, Mistral, DeepSeek, Moonshot / Kimi, Augure, and Z.ai can be selected transparently through the same gateway contract
- the repository is ready for iterative feature implementation
- the admin SPA remains operable on mobile and desktop without accumulating oversized, multi-responsibility modules as the feature surface grows

## Current End-of-Phase-1 State

The repository now contains:

- `admin-api` as the control-plane backend for auth, users, roles, provider credentials, runtime config, and conversation transfer support
- `gateway-api` as the data-plane backend for model listing, non-stream chat, and SSE chat streaming through the provider seam
- `gateway-api` as the data-plane backend for a thin OpenAI-compatible facade used by trusted internal clients such as `Open WebUI`
- `admin-web` as a role-aware SPA with public auth surfaces, user self-service, admin management, and a local chat test surface
- provider administration distinguishes operator platform credentials, encrypted tenant credentials, and individual user BYOK credentials; tenant `tenant_byok` supports an organization-managed key without requiring user BYOK
- the Providers page can test authenticated Gateway `/models` visibility for the effective default or an explicit provider, including tenant policy and model-access filtering
- `admin-api` as the same-origin control-plane facade used by `admin-web` for protected browser operations, including provider credentials, provider settings, model discovery, and image catalog access
- Postgres-backed durable control-plane persistence with encrypted provider credential storage
- Redis-backed auth revocation and other operational state where ephemeral behavior is appropriate
- BYOK provider access through user-managed provider credentials
- optional user correlation for Open WebUI traffic through a shared compatibility key plus forwarded user email header
- provider model discovery through provider adapters, including capability-specific model metadata
- tenant-aware control-plane and gateway foundations based on global users, tenant memberships, and an active tenant context
- tenant-aware technical client foundations based on integration clients and API keys
- tenant-aware technical client execution on direct gateway chat, model-listing, image-generation/edit, and structured-evaluation endpoints with minimal scope enforcement
- reusable structured evaluator profiles that return validated evidence without granting policy, grounding, authorization, or capability authority to the Gateway
- a generic Evaluation Lab for authenticated operators, bridged through the Admin API with tenant-bound service authorization and no PGS policy controls
- tenant-aware technical client administration on the `super_admin` surface, including tenant-bound integration clients, API key creation, key rotation, and key disablement
- tenant-aware provider configuration foundations based on per-tenant provider enablement, default model selection, and credential-routing policy
- tenant-aware model access foundations based on per-tenant rules for provider/model-pattern allow-deny control and image-oriented request limits
- tenant-aware usage ledger foundations based on durable `usage_events`, including capability, credential-scope attribution, and blocked request statuses
- tenant-aware policy and limit foundations based on `tenant_policies`, with an initial gateway enforcement slice for request windows, monthly budget, monthly token totals, and monthly image request counts
- tenant-aware audit and usage telemetry with an initial PostgreSQL RLS slice on telemetry tables
- tenant-aware technical client auth with an initial PostgreSQL RLS slice on `integration_clients` and `api_keys`
- first-class service-only integration-client identity, with tenant authority,
  scoped permissions, optional delegated/default users, and truthful audit and
  usage attribution
- tenant-aware image storage and history with an initial PostgreSQL RLS slice on `image_assets`, `image_jobs`, and `image_job_results`
- tenant-aware BYOK credential management with a PostgreSQL RLS slice on `user_provider_credentials`
- an initial `super_admin` tenant administration surface for cross-tenant listing, tenant policy editing, and membership visibility
- tenant policy editing is now available in the `super_admin` tenant-control surface, while the current limiter remains intentionally app-level rather than globally distributed
- shared-seam chat requests that can now carry either plain text content or normalized multimodal content blocks
- working provider integrations for NanoGPT, OpenRouter, Ollama, Groq, Google Gemini, xAI Grok, OpenAI, Anthropic Claude, Mistral, DeepSeek, Moonshot / Kimi, Augure, and Z.ai behind `packages/provider-sdk`; Augure has not yet passed credentialed QA
- frontend feature modules under `src/features/*`
- CI quality gates for typecheck, test, and build
- a local quickstart path that keeps Docker Compose as the runtime entrypoint and avoids a setup-only framework
- an initial `Image Generation Lab` in `admin-web` backed by gateway image-generation and image-editing endpoints
- operator-configurable gateway defaults for chat, image generation/editing, and video generation, with separate provider/model pairs
- a local Open WebUI use case that is intentionally trusted and compose-driven
- a production Open WebUI posture that keeps identity injection inside a trusted proxy boundary

## Phase 2 Starting Assumptions

Phase 2 should assume:

- the provider seam is already the canonical integration boundary
- tenant isolation is a mandatory boundary, not a best-effort convention
- cookie-only browser auth is the expected SPA posture
- the SPA codebase is already organized by feature and can continue to evolve incrementally
- CI quality gates already cover typecheck, test, and build
- new provider capabilities should extend `packages/provider-sdk`, not bypass it
- image history, save state, and gateway-managed reference assets belong in the application layer, not in provider packages
- image-provider packages should stay thin at the adapter boundary and split image concerns into provider catalog, model policy, transport client, request mapper, response mapper, and generation/edit services
- video-provider packages should follow the same boundary rule, with asynchronous job services replacing synchronous image-response assumptions where needed
- reusable model-family rules should stay separate from transport adapters so OpenRouter, NanoGPT, and future native providers can share them without transport inheritance

The next planned capability expansion is:

- broader provider coverage for image generation and image editing behind the existing provider seam
- broader provider coverage for provider-owned image catalogs behind the existing provider seam
- provider-owned capability metadata such as supported aspect ratios, response formats, resolutions, output formats, background modes, quality presets, input fidelity, compression ranges, and request limits flowing from model catalogs to the UI
- future providers beyond the current NanoGPT, xAI, Google, OpenAI, and OpenRouter image implementations behind the same seam
- reference-image workflows that keep uploaded image handling and provider dispatch behind application APIs
- paginated image job history and reusable saved/generated assets for operators
- deployment hardening if Open WebUI identity correlation evolves into a full shared-identity story across both UIs
- broader provider-by-provider multimodal chat support for image attachments behind the existing seam
- a reusable media-generation foundation that starts with OpenRouter-backed image-to-video and now also supports NanoGPT-backed Kling-family video routing while remaining text-to-video compatible at the seam
- a reusable media-generation foundation that now supports OpenRouter-backed video, NanoGPT-backed video, xAI native video, and Google Veo/Omni video behind the same provider seam
- a reusable model-family capability layer so Kling-family video rules can be attached through OpenRouter and NanoGPT without duplicating them in `gateway-api`
- a shared native Kling foundation inside model-family-capabilities, including conservative native specs, capability intersection, and diagnostics for provider gaps or unsafe defaults
- asynchronous video jobs with normalized statuses, polling, result download, and ledger attribution
- application-owned artifact ingestion so provider-owned video URLs are never exposed as durable frontend references
- future direct video integrations beyond the current OpenRouter, NanoGPT, xAI, and Google paths after those pipelines are proven end to end

Current image-provider posture is:

- `NanoGPT` image models are exposed for generation and editing, with provider-owned capability metadata and paid-model distinctions flowing through the catalog
- `xAI Grok` image models are exposed for generation and editing
- `Google Gemini` image models are exposed for generation and editing
- `OpenAI GPT Image` is exposed for generation and editing through the same seam, with provider-owned capability metadata controlling the UI affordances
- `OpenRouter` is exposed for image generation and image editing through the same seam, with reused capability metadata where the underlying model family already exists in another provider package
- `Z.ai` is exposed for image generation through the same seam, with a provider-owned native image client and a static image catalog fallback when upstream model discovery is unavailable or undocumented

Current provider onboarding posture for the newest text providers is:

- `Moonshot / Kimi` is treated as OpenAI-compatible for chat, model listing, and streaming
- `Augure` uses the shared OpenAI-compatible text adapter for chat, model listing, and streaming; it omits LXP's internal user identifier upstream
- `Z.ai` chat is routed through the shared OpenAI-compatible adapter path, while image generation remains native to `provider-zai`
- `Z.ai` model discovery currently attempts `GET /models` as a best-effort compatibility probe even though the official API reference does not document that endpoint; the gateway docs should continue to call that out explicitly

Current multimodal chat posture is:

- the shared gateway chat contract can now carry structured `text` and `image_url` content blocks
- the OpenAI-compatible facade can preserve those blocks into the gateway seam for trusted internal clients such as Open WebUI
- provider support remains provider-specific
- providers that are still text-only in gateway chat should reject image attachments explicitly rather than accepting them partially

Phase 2 should not spend time re-litigating those foundation choices unless a concrete failure mode appears.

Current Open WebUI posture is:

- Open WebUI can talk to `gateway-api` through the OpenAI-compatible facade
- the gateway can aggregate models across the authenticated user's accessible providers
- the gateway can optionally resolve the effective user from `X-OpenWebUI-User-Email` when the deployment explicitly trusts that header
- this is enough to make provider usage follow the mapped gateway user in a trusted deployment, but it is not yet a full SSO/session-sharing implementation between Open WebUI and the admin SPA
- the gateway remains the BYOK and security authority, not Open WebUI
- production deployments should strip identity headers at the public proxy boundary and inject them only from trusted infrastructure
- gateway execution should emit tenant-aware audit and usage records for traceability and future quota/billing work
- gateway provider execution should now resolve through tenant provider configuration before credential fallback and provider dispatch
- tenant-scoped analytics can now read directly from the durable usage ledger for summary, provider, and model breakdowns
- the first database-level isolation backstop is now in place for telemetry through transaction-scoped `app.tenant_id` plus PostgreSQL RLS on `audit_logs` and `usage_events`
- technical-client authentication now also uses a database-level backstop by resolving API keys inside a transaction-scoped `app.api_key_hash` context before switching to `app.tenant_id`

- technical-client traffic is now scoped at the application layer by operation, with explicit `chat:completion`, `models:list`, `image:generate`, and `image:edit` checks before provider dispatch
- provider model listing and image catalog exposure are now filtered through tenant model-access rules before they are returned to callers
- image asset access and image job persistence now also run behind a database-level tenant backstop through transaction-scoped `app.tenant_id` plus PostgreSQL RLS
- BYOK credential reads and writes now also run behind a database-level tenant backstop through transaction-scoped `app.tenant_id` plus PostgreSQL RLS

## Registration Email Verification

The public registration foundation can establish email possession for a resolved tenant when tenant registration is enabled and the selected SMTP or MailerSend provider is ready. It does not create a user, membership, role, password, or session.

## Structured Evaluation

Structured Evaluation service identities require an encrypted tenant-owned
provider credential matching the provider selected by the server profile.
Personal provider tokens remain personal, provider secrets are not selected
from environment variables for this workload, and PGS remains unaware of the
provider, model, and credential. The PGS-to-Gateway integration key and the
Gateway-to-provider tenant credential are separate security boundaries.

The Gateway may produce validated structured evidence through allowlisted,
server-controlled profiles. Downstream systems such as PGS remain responsible
for interpreting that evidence and making policy or capability decisions. The
operator Evaluation Lab is a bounded diagnostic surface, not a policy workbench.

Evaluation execution accepts only a tenant-bound service-only integration
identity. The expected-tenant header is mandatory and must match the tenant
resolved from the key. Evaluation Lab and PGS are provisioned as distinct
clients with distinct keys, and the Gateway deadline actively cancels provider
transport rather than only abandoning the local wait.

## Chat reasoning

Reasoning controls are properties of an exact model on an exact route. The
Gateway validates a canonical request and rejects unknown, mandatory-disable,
or unsupported-effort combinations instead of silently changing them.

Chat Lab reasoning controls are projected from live model catalog metadata.
The same reviewed resolver projects both the `admin-api` catalog used by Chat
Lab and the `gateway-api` catalog and request validation.
Native provider capability fields are authoritative when present; aggregator
catalog fields describe the effective routed capability. Missing API metadata
is shown as unknown unless an exact reviewed route identity supplies documented
evidence, so aliases and future model names are never classified by
UI copy or regular expressions alone.
