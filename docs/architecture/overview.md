# Architecture Overview

## Media job completion

A tenant advisory lock serializes video reservations. Submission attribution and
the provider ID become visible together. A tenant and user scoped row lock
serializes completion, including durable asset records and usage attribution.
The SDK pins remote-media downloads to validated public DNS answers. See
[ADR-018](decisions/ADR-018-credential-scoped-model-discovery.md) and the
[deployment gates](../delivery/pr34-video-release.md) for remaining operational requirements.

## Public Tenant Resolution

`admin-api` resolves public registration context through explicit tenant hostname
mappings and disabled-by-default tenant settings. A single active tenant can be
the default; multi-tenant deployments require an exact enabled mapping. The
runtime endpoint returns only a public tenant slug, display name, and effective
registration flag. See ADR-010 for hostname and proxy trust rules.

## System Context

The platform separates the data plane from the control plane.

- `admin-web` talks to `admin-api`
- `admin-web` uses `admin-api` as the same-origin control-plane facade for protected admin operations such as provider credentials, provider settings, model discovery, and image/video catalog access
- The Providers page also calls the authenticated `gateway-api` `/api/v1/models` route for an explicit diagnostic of effective user-visible model access; regular catalog editing flows continue to use the control-plane facade
- `admin-api` and `gateway-api` use the same reviewed chat reasoning resolver for their model catalogs; Chat Lab receives its effective route capabilities from `admin-api`
- clients or trusted internal callers talk to `gateway-api`
- trusted internal callers such as `Open WebUI` can use a thin OpenAI-compatible facade exposed by `gateway-api`
- `gateway-api` talks to provider adapters through `provider-sdk`
- `provider-nanogpt`, `provider-openrouter`, `provider-ollama`, `provider-groq`, `provider-google`, `provider-xai`, `provider-openai`, `provider-anthropic`, `provider-mistral`, `provider-deepseek`, `provider-moonshot`, `provider-augure`, and `provider-zai` are concrete provider implementations behind the same seam

The seam is evolving from a chat-only adapter into a capability-oriented provider surface.

[ADR-018](decisions/ADR-018-credential-scoped-model-discovery.md) defines
credential-scoped xAI and Google model discovery. The adapters use discovered
identities and project documented execution constraints over their metadata.

For local onboarding, the platform may also be started through an additive Docker Compose quickstart that brings up Postgres, Redis, migrations, `admin-api`, `gateway-api`, and `admin-web` together.

That quickstart is an operator entrypoint only.

It does not change the application boundaries and it does not move setup logic into a separate framework.

For a more serious single-host deployment, the platform may also be started through a separate VPS-oriented Compose entrypoint that keeps the runtime services on loopback and expects a reverse proxy at the public edge.

## Boundary Rules

### Data Plane

`gateway-api` handles:

- request intake
- caller authentication from cookie or bearer access token
- optional trusted OpenAI-compatible caller authentication from a shared API key plus forwarded user identity headers
- identity resolution from `emailHash`
- provider credential resolution
- provider dispatch
- model listing
- streaming passthrough
- normalized non-stream response delivery
- capability-specific execution such as image generation and image editing through the same provider seam
- an OpenAI-compatible HTTP facade for trusted internal clients without bypassing the shared provider seam

It must not import provider-specific implementation details directly.

### Control Plane

`admin-api` manages:

- login, refresh, logout, and session resolution
- users and role-aware admin workflows
- super-admin tenant control workflows
- encrypted provider credential writes and resets
- same-origin control-plane proxying for protected admin-web operations that need gateway-backed catalogs or runtime execution
- runtime config for the SPA
- conversation import and export support
- control-plane health and settings surfaces

`admin-api` is the durable source of truth for control-plane identity and secret administration.

`admin-web` is the operator-facing SPA for both administrator and end-user control-plane workflows.

Protected browser control-plane calls should stay on the admin origin through `admin-api`, not go directly to the public `gateway-api` origin.
The read-only Gateway model visibility diagnostic is an intentional exception because its result must include Gateway authentication, tenant provider enablement, credential resolution, and model-access filtering.

### Shared Packages

- `contracts` contains transport-layer contracts
- `domain` contains framework-agnostic domain concepts
- `model-family-capabilities` contains reusable model-family detection, normalization, and validation logic
- `provider-sdk` defines the provider integration seam
- `provider-nanogpt` implements NanoGPT behind the seam
- `provider-openrouter` implements OpenRouter behind the seam
- `provider-ollama` implements Ollama behind the seam
- `provider-groq` implements Groq behind the seam
- `provider-google` implements Google Gemini behind the seam
- `provider-xai` implements xAI Grok behind the seam
- `provider-openai` implements OpenAI behind the seam
- `provider-anthropic` implements Anthropic Claude behind the seam
- `provider-mistral` implements Mistral behind the seam
- `provider-deepseek` implements DeepSeek behind the seam
- `provider-moonshot` implements Moonshot / Kimi behind the seam
- `provider-augure` implements Augure text chat behind the shared OpenAI-compatible adapter; credentialed QA remains pending
- `provider-zai` implements Z.ai behind the seam

`provider-sdk` should remain capability-oriented rather than provider-shaped.

The seam should expose explicit surfaces for:

- chat completion
- model catalog listing
- image provider catalog listing
- image generation
- image editing with reference images
- video provider catalog listing
- video job submission
- video job polling
- video result download

For chat, that shared seam now also carries normalized message content in either of these forms:

- a plain string
- a list of normalized content blocks such as `text` and `image_url`

Model catalog results may also carry capability-specific metadata needed by the UI and gateway orchestration, such as:

- image-capable model flags
- provider-defined supported image aspect ratios
- provider-defined supported image response formats and resolutions
- provider-defined output formats, background modes, fidelity levels, quality presets, and compression ranges
- provider-defined request limits such as max generated images or max reference images
- provider-defined video durations, resolutions, supported frame-image types, passthrough allowances, and pricing hints

`gateway-api` must orchestrate those surfaces without learning provider-specific endpoint rules.

Reusable model-family semantics should also remain outside `gateway-api`.

That means:

- transport adapters own upstream HTTP behavior
- `model-family-capabilities` owns reusable family semantics such as Kling video constraints
- model-family-capabilities now also owns the conservative native Kling foundation and the projection/intersection logic consumed by aggregator video transports
- `gateway-api` consumes neutral metadata and validation results rather than provider-specific family branches

Shared image-reference safety rules that apply across providers should live in the provider seam rather than being reimplemented independently in each adapter.

## Persistence Posture

The current architecture uses relational persistence for:

- tenants
- tenant memberships
- users
- roles
- provider credentials

Postgres is the durable source of truth for control-plane identity and encrypted provider secrets.

The tenant boundary is now modeled explicitly:

- `users` remain global identities
- `tenants` represent isolation domains
- `tenant_memberships` attach users to tenants with tenant-scoped roles
- tenant-owned tables must carry `tenant_id`
- `tenant_provider_configurations` now define per-tenant provider enablement, default text/image models, and credential-routing policy
- `tenant_model_access_rules` now define per-tenant provider/model-pattern allow-deny behavior and a first slice of capability-specific limits for image requests
- `usage_events` now acts as the durable tenant usage ledger, carrying capability, credential-scope attribution, technical caller/key attribution, optional user attribution, and blocked request statuses for later quota and billing work
- `tenant_policies` now define per-tenant operational guardrails such as request windows, monthly budget, monthly token totals, image request volume, logging posture, and retention defaults
- tenant-aware credential resolution prefers user-scoped credentials only when the tenant allows override, then falls back to tenant defaults
- technical clients authenticate as first-class tenant-scoped service principals through `integration_clients` and `api_keys`; forwarded or default human identity is optional, remains distinct from the caller, and is never synthesized
- tenant-scoped technical clients can now authenticate against direct gateway chat, model-listing, image-generation/edit, and structured-evaluation endpoints, with operation scopes enforced before provider dispatch
- structured evaluation resolves an allowlisted server profile into the existing tenant policy, model-access, credential, provider, audit, and usage seams; server-controlled output constraints remain canonical at the provider seam and are translated only inside supporting adapters; it is a terminal inference route that returns evidence only, leaving PGS or another caller as the policy decision point
- the Evaluation Lab is a control-plane bridge: the Admin API derives the active tenant from an authenticated `operator` or `tenant_admin`, selects a tenant-bound `evaluation:invoke` key server-side, and rejects any mismatch between the expected tenant and the tenant resolved by the Gateway; React never receives the key or arbitrary execution controls
- control-plane operators can now manage those tenant-scoped technical clients through the `super_admin` tenant-control surface, including API key creation, rotation, and disablement
- `audit_logs` and `usage_events` now also use PostgreSQL row-level security as a second line of defense, with the gateway setting `app.tenant_id` transactionally before telemetry writes
- `integration_clients` and `api_keys` now also use PostgreSQL row-level security, with technical-client key lookup bootstrapped through a transaction-scoped `app.api_key_hash` before the gateway narrows the session to `app.tenant_id`
- `image_assets`, `image_jobs`, and `image_job_results` now also use PostgreSQL row-level security, with image reads and writes executed inside transaction-scoped tenant context
- `user_provider_credentials` now also uses PostgreSQL row-level security, with both `gateway-api` runtime resolution and `admin-api` credential management executing inside transaction-scoped tenant context

The next media-generation persistence step is intentionally separate from the current image tables:

- video outputs must not be stored as database blobs or data URLs
- application-owned media tables should store metadata and storage references only
- generated video files belong in dedicated storage outside Postgres

Redis is used for short-lived auth and operational state such as:

- revoked token tracking
- refresh rotation state
- gateway circuit-breaker state if stored outside Postgres

## Security Posture

The initial architecture assumes:

- secure admin authentication
- encrypted provider credentials
- clear identity boundaries
- no unsafe browser token storage patterns
- cookie-only browser session posture for the SPA
- application-level encryption for stored provider API secrets
- authenticated tenant resolution from a trusted session, JWT claim, or technical integration context
- short-lived access tokens with server-side revocation support
- gateway-side identity resolution from `emailHash`, not a caller-supplied internal user id
- optional trusted-header correlation for OpenAI-compatible internal callers only when a shared API key and trusted deployment boundary are in place
- separate local and deployed Open WebUI runtime profiles so that permissive lab settings do not silently become production defaults
- generalized error handling that avoids overexposing account and token state to callers
- write-only or masked-only handling for provider secrets in administrative workflows
- no tenant-owned repository access without tenant scoping in the application layer
- a first RLS slice is active for tenant-owned telemetry tables, with broader table coverage still treated as follow-on hardening work
- technical-client authentication now has a database-level backstop for `integration_clients` and `api_keys`
- image history, asset access, and image-job persistence now also have a database-level tenant isolation backstop
- BYOK credential resolution and administration now also have a database-level tenant isolation backstop
- tenant provider enablement and default model selection are now part of the runtime resolution path before provider dispatch
- tenant-aware usage telemetry now records both `integrationClientId` and `apiKeyId` when technical-client traffic is involved
- tenant-scoped analytics in `admin-api` and `admin-web` now aggregate directly from `usage_events` rather than maintaining a second usage table
- tenant model-access enforcement now sits between tenant provider resolution and provider dispatch, and also filters provider model/catalog listings before they are returned to callers
- tenant policy enforcement now sits between tenant model-access evaluation and credential resolution, and currently blocks on app-level request windows plus usage-ledger-derived budget, token, and image thresholds
- `blocked_by_quota` usage events are now emitted when those policy thresholds reject a request before provider dispatch

## UI Posture

Phase 1 uses one SPA with role-aware navigation:

- admins see administrative and user self-service surfaces
- users see only self-service and chat-test surfaces

The SPA reads:

- session state from backend auth endpoints
- feature flags from a public runtime-config endpoint
- local chat persistence from IndexedDB

The UI codebase should evolve toward small feature modules rather than large page-bound files that combine transport, orchestration, persistence, and rendering concerns in one place.

That refactor direction is already underway in `admin-web` through `features/auth`, `features/chat`, `features/providers`, and `features/users`.

Refactor work that improves SRP, DRY, and testability remains in scope when it preserves behavior and keeps the feature delivery posture truthful.

Interactive surfaces should expose stable test anchors for future end-to-end automation.

The preferred browser automation convention is a minimal `data-testid` policy applied only to:

- user-triggered controls
- durable page anchors
- repeated dynamic items that need deterministic selection

## Primary Risk

The main architectural failure mode is leaking provider-specific logic into `gateway-api`.

If that boundary collapses, the new repository will recreate the coupling problems it was meant to eliminate.

## Provider Access Posture

The seam must support transparent provider execution without forcing `gateway-api` to understand each provider's auth model.

Provider adapters receive a provider access configuration that may contain:

- `apiKey`
- `baseUrl`
- provider-scoped headers

This allows:

- `NanoGPT` and `OpenRouter` to use bearer-token style auth
- `Groq` to use bearer-token auth through an OpenAI-compatible endpoint
- `Google Gemini` to use bearer-token auth for chat through Google's OpenAI-compatible Gemini API and `x-goog-api-key` auth for native image generation through Gemini `generateContent`
- `xAI Grok` to use bearer-token auth through an OpenAI-compatible endpoint
- `OpenAI` to use bearer-token auth through the OpenAI chat completions, models, and images endpoints
- `Anthropic Claude` to use `x-api-key` auth plus Anthropic-specific message and model endpoints
- `Mistral` to use bearer-token auth through its chat completions and models endpoints
- `DeepSeek` to use bearer-token auth through its OpenAI-compatible models and chat completions endpoints
- `Moonshot / Kimi` to use bearer-token auth through its OpenAI-compatible models and chat completions endpoints
- `Augure` to use bearer-token auth through its OpenAI-compatible models and chat completions endpoints while omitting LXP's internal user identifier upstream
- `Z.ai` to use bearer-token auth through an OpenAI-compatible chat endpoint plus a native image-generation endpoint
- `Ollama` to use either a local/runtime endpoint or Ollama Cloud with bearer auth

`gateway-api` resolves and decrypts provider access data, but it does not interpret provider-specific transport rules.

The same posture now applies when `gateway-api` is called through the OpenAI-compatible facade used by `Open WebUI`:

- the facade only translates transport shape such as `/models` and `/chat/completions`
- provider selection and credential resolution still happen inside the gateway against the authenticated or correlated internal user
- forwarded user identity from Open WebUI remains an application-level trust decision, not a provider concern
- for local development, a shared compatibility API key plus a trusted forwarded email header is acceptable
- for a deployed VPS or externally reachable environment, the trusted header should only be accepted from a reverse proxy or other bounded trust zone
- for a deployed VPS or externally reachable environment, the compatibility facade should remain on an internal path when possible, with the public edge stripping user-identity headers before requests reach the trusted Open WebUI deployment
- for stronger long-term production posture, user correlation should eventually sit behind `OIDC`, `proxy-auth`, or another authenticated trusted boundary rather than relying only on a plain forwarded email header
- the Open WebUI client must not be treated as the source of truth for provider access or usage attribution
- `gateway-api` remains the BYOK and authorization authority for provider credentials, defaults, and request execution

## Provider Capability Expansion

The seam now supports image generation, image editing, and image-provider catalog listing through the shared adapter surface.

The same seam now supports asynchronous video generation.

The seam also now supports normalized multimodal chat inputs so that OpenAI-compatible clients can send image attachments without pushing client-specific payload rules into `gateway-api`.

That expansion should preserve the current boundary by extending `provider-sdk` with explicit capability contracts instead of adding provider-specific branching in `gateway-api`.

The architectural direction is:

- keep chat and image workflows as separate capability methods
- keep asynchronous video workflows as explicit capability methods rather than forcing them into synchronous image-style contracts
- keep multimodal chat content normalized at the seam instead of teaching `gateway-api` OpenAI-, Anthropic-, or provider-native attachment payload shapes
- keep capability support explicit per adapter rather than inferred from provider id
- allow model catalogs to remain provider-owned, capability-aware, and able to expose normalized capability metadata such as supported image aspect ratios, response formats, resolutions, output formats, quality presets, background modes, fidelity controls, compression ranges, lifecycle state, and request limits
- allow image requests to carry prompt text plus zero or more reference images
- keep provider-specific payload mapping inside provider packages

For video generation specifically, the application boundary should assume:

- a submit phase that returns a job immediately
- polling or webhook completion at the provider edge
- application-owned persistence of job state transitions
- application-owned storage of downloadable output metadata
- application-owned download and history APIs for the frontend
- image-to-video as the first MVP path, with text-to-video preserved as a compatible request shape
- provider artifact URLs used only as transient ingestion inputs, never as durable frontend references
- idempotent submission and retry behavior so duplicate upstream jobs are not created once a provider job id is recorded
- bounded retry, exponential backoff, and terminal-state protection for pollers
- cancellation normalized in gateway state, with provider-side cancellation remaining best-effort when unsupported or partial

Reference images should be passed through the seam in normalized forms such as:

- public image URLs
- data URLs for uploaded or local image content

When a provider cannot consume remote URLs directly, the provider package may still normalize public HTTPS image URLs into provider-native inputs by using shared seam utilities, but it must still opt into and preserve the security controls for that fetch path.

At minimum, that means blocking localhost, private-network targets, and unsupported content types before any bytes are forwarded to the upstream provider.

The first concrete provider implementations are xAI Grok Imagine behind `packages/provider-xai`, Google Nano Banana behind `packages/provider-google`, and OpenAI GPT Image behind `packages/provider-openai`.

Per the xAI docs, image operations use dedicated image endpoints rather than chat endpoints:

- `/v1/images/generations` for prompt-based generation
- `/v1/images/edits` for prompt-based editing with source images

Those endpoint details belong only in the xAI provider package.

Per the Google Gemini docs, image operations use the native Gemini `generateContent` API rather than the OpenAI-compatible chat surface already used for text workflows.

Those provider-specific details also belong only in the Google provider package.

Per the OpenAI docs, image generation uses `/v1/images/generations`, while image edits are documented as multipart requests against `/v1/images/edits`.

Those provider-specific details also belong only in the OpenAI provider package.

At the moment, the gateway exposes OpenAI GPT Image as generation and editing through the shared seam. The provider package owns the image-specific request and response mapping, while the gateway stays unaware of the endpoint shape.

OpenRouter now supports image generation and image editing behind the same seam through `/api/v1/chat/completions`, with image-capable model discovery, provider-owned option mapping, reference-image message construction, and normalized image-response parsing inside `packages/provider-openrouter`.

Z.ai now follows the same boundary rule with a split implementation:

- chat goes through the shared OpenAI-compatible text adapter
- image generation stays in a provider-owned native client targeting `/images/generations`
- model listing currently attempts `GET /models` as a best-effort compatibility path, but the architecture treats that endpoint as uncertain because it is not explicitly documented in the official API reference

The seam itself should only know about normalized image-generation and image-editing requests and responses, provider image catalogs, and shared image-reference utilities.

The application layer now owns:

- image provider catalog aggregation for UI consumption
- gateway-managed image asset upload and retrieval
- image job persistence and paginated history
- save state for generated assets
- resolution of gateway-managed asset references into provider-consumable image inputs before provider dispatch
- future media-job persistence and media-asset storage orchestration for asynchronous video flows
- the policy that video files are stored outside Postgres while metadata remains tenant-scoped and queryable
- ingestion of successful provider artifacts into application-owned storage before any durable asset reference is returned to callers

Provider adapters remain responsible only for:

- provider communication
- provider-owned model catalogs and defaults
- provider-owned image catalogs and defaults
- provider-specific validation and payload mapping
- provider-specific response normalization

The current image-provider implementation pattern is now explicit across `provider-openai`, `provider-xai`, `provider-google`, `provider-nanogpt`, `provider-openrouter`, and `provider-zai`:

- a provider-owned image catalog/registry for model descriptors and defaults
- a provider model-policy module for capability checks and request validation
- a provider transport client for upstream HTTP concerns
- provider-specific request mappers
- provider-specific response mappers
- thin generation and edit services
- a thin adapter that orchestrates those pieces and exposes only the shared seam

That pattern is the reference architecture for future image-capable providers.

The same pattern now also applies to the current OpenRouter, NanoGPT, xAI, and Google video transports, with job submission, polling, and download services replacing synchronous image response handling where required. Google Veo uses long-running operations while Omni uses Interactions and file-state polling; both stay inside `provider-google`.

The intent is:

- `index.ts` remains a composition root only
- catalog changes should be mostly declarative when adding or retiring a model
- model capability decisions stay centralized in provider-owned policy modules
- request normalization, endpoint choice, HTTP transport, and response parsing must not collapse back into a single class
- `gateway-api` continues to see only the shared provider seam, not provider-specific image endpoint rules
- new image-capable providers should follow the same pattern now used by NanoGPT, OpenAI, xAI, Google, OpenRouter, and Z.ai

## OpenAI-Compatible Internal Clients

`gateway-api` now also exposes a thin OpenAI-compatible surface for trusted internal clients such as `Open WebUI`.

That facade currently covers:

- `GET /api/v1/openai/models`
- `POST /api/v1/openai/chat/completions`

Its architectural role is intentionally narrow:

- translate a standard OpenAI-compatible transport into the existing gateway request shape
- aggregate model discovery across accessible providers
- preserve the existing provider seam, credential resolution, and gateway-owned auditing behavior

It must not become a parallel provider implementation layer.

The first supported use case is local `Open WebUI` talking to a host-run `gateway-api` through Docker Compose.

Open WebUI can also forward user identity headers such as `X-OpenWebUI-User-Email`.

When explicitly enabled in the gateway runtime, those headers allow per-user credential resolution against the existing gateway user table.

This gives the platform a practical identity-correlation path for Open WebUI traffic without teaching provider packages anything about Open WebUI itself.

For chat payloads, the facade can now translate OpenAI-style multimodal message content into the gateway's normalized chat-content blocks.

That does not mean every provider supports chat image attachments yet.

Current provider behavior remains explicit:

- providers with chat adapters that still only support text must reject image attachments clearly
- the compatibility facade still covers `/models` and `/chat/completions`, not provider image-generation endpoints

## UI Direction

The operator-facing surface for this capability is an `Image Generation Lab` in `admin-web`.

That UI should remain behind the same backend boundaries already used for chat:

- `admin-web` should talk to application APIs, not directly to providers
- provider credential reuse should follow the existing BYOK model
- reference image upload, prompting, result display, save actions, and history pagination should be capability-specific UI concerns, not provider-specific page logic

## Registration Email Verification

`admin-api` owns tenant-aware registration email verification. It uses a selected global SMTP or MailerSend provider, digest-only challenge persistence and Redis abuse limits. It establishes only proof of email possession; account creation remains a separate flow.

## Structured Evaluation Boundary

PGS and the Evaluation Lab are tenant-bound service callers of the Gateway's
server-controlled structured evaluation profile. Provider/model selection and
provider credentials remain inside the Gateway and behind `provider-sdk`; PGS
never becomes a provider implementation. Integration-client scopes form a
ceiling and API-key scopes form a delegated subset, with their intersection used
at authentication time. Service-only evaluation resolves only the active
encrypted tenant credential matching the profile provider. It ignores user BYOK
and environment-backed platform fallback and never fabricates a user. This
execution route also requires an expected-tenant header matching the
authenticated client, rejects user-bound integration identities, and propagates
its deadline as an abort signal through `provider-sdk` to provider transport.
Evaluation Lab and PGS use distinct integration clients and API keys so their
rotation, revocation, and audit attribution remain independent. These
boundaries are formalized by
`docs/architecture/decisions/ADR-012-service-evaluation-provider-credentials.md`
and
`docs/architecture/decisions/ADR-013-structured-evaluation-execution-hardening.md`;
the PR14 audit and validation record is in
`docs/delivery/pr14-provider-credential-stabilization.md`.

Text reasoning uses an exact model-on-route capability boundary. A reviewed
native registry and runtime aggregator metadata remain independent of provider
wire serialization. Unsupported, unknown, mandatory-disable, and invalid-effort
requests fail before dispatch. ADR-016 supersedes the earlier heuristic pass.

Model discovery adds a separate evidence boundary for Chat Lab. A normalized
`ModelReasoningCapability` records support, available control styles, defaults,
and the provider API that supplied the claim. Anthropic, NanoGPT, OpenRouter,
and Ollama populate it from their catalog endpoints. OpenAI-compatible adapters
preserve an explicit `capabilities.reasoning` field if an upstream implements
one, but they do not infer support from an ID when the standard `/v1/models`
object is minimal. OpenRouter null efforts remain unknown, and Ollama thinking
levels are distinct from boolean thinking. ADR-016 records the hardened source
and precedence decision.
