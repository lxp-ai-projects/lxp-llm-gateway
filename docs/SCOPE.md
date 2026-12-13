# lxp-llm-gateway Scope

## Purpose

`lxp-llm-gateway` is a new monorepo for a multi-provider LLM gateway platform.

The goal is to start from a clean architecture instead of carrying forward the structural debt of the previous proxy implementation.

The repository must provide:

- a gateway API for LLM traffic
- an OpenAI-compatible gateway facade for trusted internal clients such as Open WebUI
- an admin API for control-plane operations
- an admin web application for management workflows
- shared packages for contracts, domain concepts, and provider integration seams

## Video release scope

Grok Imagine Video 1.5 and Lite use the existing asynchronous media job lifecycle.
The [release checks](delivery/pr34-video-release.md) cover tenant-scoped completion,
remote media egress, durable storage and opt-in provider verification.

## Delivery Philosophy

The current xAI and Google adapters support credential-scoped discovery and
native media workflows. See [the multimodal API guide](api/multimodal-providers.md)
for implemented capabilities and limits.

The initial implementation must be intentionally minimal.

It should:

- preserve the lessons learned from the previous project
- avoid speculative packages and premature abstractions
- establish healthy boundaries from day one
- keep provider expansion behind the seam without leaking provider-specific logic into `gateway-api`

## Initial Product Scope

Phase 1 includes:

- a functional monorepo workspace
- foundational documentation
- an operational `gateway-api`
- an operational `admin-api`
- an operational `admin-web`
- a provider abstraction layer kept behind `provider-sdk`
- a single provider implementation: `NanoGPT`
- Postgres persistence for users, roles, and encrypted provider credentials
- Redis-backed auth/session operational state
- local development infrastructure
- CI-ready scripts and workflows for typecheck, build, and test, with coverage as an informative signal
- working provider implementations for:
  - `NanoGPT`
  - `OpenRouter`
  - `Ollama`
  - `Groq`
  - `Google Gemini`
  - `xAI Grok`
  - `OpenAI`
  - `Anthropic Claude`
  - `Mistral`
  - `DeepSeek`
  - `Moonshot / Kimi`
  - `Augure`
  - `Z.ai`
- local development infrastructure with Redis or Valkey
- a Docker Compose based local quickstart foundation that can start the runtime apps plus required infrastructure with minimal manual setup
- a separate Docker Compose based VPS deployment foundation for production-like single-host installs
- a first local integration use case with Open WebUI against the host-run gateway
- an initial OpenAPI placeholder
- basic CI-ready scripts for lint, build, and test
- incremental UI hardening and refactor work that preserves behavior while improving maintainability, testability, and mobile operability
- provider administration for chat, image, and video defaults; user credential enablement; tenant-managed encrypted provider keys; and an authenticated Gateway model-visibility diagnostic

Phase 1 does not include:

- a broad provider marketplace beyond `NanoGPT`, `OpenRouter`, `Ollama`, `Groq`, `Google Gemini`, `xAI Grok`, `OpenAI`, `Anthropic Claude`, `Mistral`, `DeepSeek`, `Moonshot / Kimi`, `Augure`, and `Z.ai`
- quota engines
- policy engines
- advanced billing or cost governance
- event-driven workers
- speculative subsystems beyond the current control-plane and gateway needs

The next seam expansion is intentionally incremental:

- introduce a reusable media-generation foundation in the shared seam
- land asynchronous video generation behind that seam starting with OpenRouter Video and then extending the same transport pattern to NanoGPT video
- prove image-to-video first while keeping text-to-video compatibility in the shared contracts
- introduce a reusable model-family capability layer so shared family rules such as Kling video do not get duplicated across aggregators
- keep backend contract stabilization ahead of any new workspace UI surface
- avoid implementing OpenRouter, xAI direct, and other future video transports all at once

That staged rollout has now advanced to four video-capable provider packages behind the seam:

- `packages/provider-openrouter` for OpenRouter video
- `packages/provider-nanogpt` for NanoGPT video
- `packages/provider-xai` for xAI native video
- `packages/provider-google` for native Veo generation and Omni Interactions video

The repository now treats multi-tenancy as a first-class architectural concern:

- users remain global identities
- tenant isolation is enforced through `tenants`, `tenant_memberships`, and an active tenant session context
- tenant-owned data must carry `tenant_id`
- provider credential resolution must remain tenant-aware and support tenant-default plus user-override behavior
- tenant-owned provider behavior is now explicitly modeled through `tenant_provider_configurations` for enablement, default text/image models, and credential routing policy
- tenant-aware audit and usage telemetry is persisted in Postgres, with an initial PostgreSQL RLS slice protecting those telemetry tables
- tenant-aware technical clients now have an initial PostgreSQL RLS slice protecting `integration_clients` and `api_keys`
- tenant-aware image assets and job history now have a PostgreSQL RLS slice protecting `image_assets`, `image_jobs`, and `image_job_results`
- tenant-aware BYOK provider credentials now have a PostgreSQL RLS slice protecting `user_provider_credentials`
- `admin-api` and `admin-web` now expose an initial `super_admin` tenant-control surface for tenant listing, tenant settings, and membership visibility
- the `super_admin` tenant-control surface now also manages provider configurations per tenant, including provider enablement, tenant defaults, and credential-mode fallback policy
- tenant-aware technical clients can now call direct gateway chat, model-listing, image-generation/edit, and structured-evaluation endpoints through tenant-scoped API keys, with operation scopes including `evaluation:invoke`
- structured evaluation is a reusable terminal inference capability: server-controlled profiles return validated evidence while downstream services such as PGS retain all policy and capability authority
- the authenticated Evaluation Lab lets `operator` and `tenant_admin` users probe those profiles through a tenant-bound Admin API service identity without exposing M2M or provider credentials to the browser
- tenant-aware usage telemetry now attributes technical traffic down to both `integrationClientId` and `apiKeyId`
- `admin-api` and `admin-web` now expose a super-admin tenant-control surface for tenant-scoped `integration_clients` and `api_keys`, including create, disable, and rotate workflows
- tenant-owned model access is now explicitly modeled through `tenant_model_access_rules`, with an initial super-admin UI for allow/deny rules, provider/model-pattern scoping, and image-oriented request limits
- `usage_events` is now being used as the durable tenant usage ledger, including capability, credential-scope attribution, and blocked-by-policy or blocked-by-quota statuses
- `admin-api` and `admin-web` now expose a first tenant-scoped analytics surface backed directly by that usage ledger
- tenant-owned policies and limits are now explicitly modeled through `tenant_policies`, with an initial app-level enforcement slice for request windows, monthly budget, monthly token totals, and monthly image request counts
- public registration configuration is tenant-aware, disabled by default, and resolved from explicit tenant hostname mappings

## Recommended Stack

### Workspace and Tooling

- `pnpm`
- `turbo`
- `typescript`
- `eslint`
- `prettier`

### Backend

- `NestJS`
- `Jest`
- `OpenAPI / Swagger`
- `class-validator`
- `class-transformer`

Durable control-plane persistence is now handled by Postgres.

Redis remains part of the phase for revocation, refresh rotation state, and similar short-lived operational concerns.

### Frontend

- `React 19`
- `Vite`
- `TypeScript`
- `Mantine UI`
- `react-router-dom`
- `@tanstack/react-query`
- `i18next`
- `Vitest`

### Local Infrastructure

- `Docker`
- `Docker Compose`
- `Redis` or `Valkey`

## Initial Repository Structure

```text
lxp-llm-gateway/
|-- AGENTS.md
|-- README.md
|-- package.json
|-- pnpm-workspace.yaml
|-- turbo.json
|-- tsconfig.base.json
|-- .gitignore
|-- .editorconfig
|-- .prettierrc.json
|-- eslint.config.js
|
|-- docs/
|   |-- architecture/
|   |   |-- overview.md
|   |   `-- decisions/
|   |-- delivery/
|   |   `-- roadmap.md
|   |-- product/
|   |   `-- system-scope.md
|   `-- api/
|       `-- openapi.yaml
|
|-- apps/
|   |-- gateway-api/
|   |-- admin-api/
|   `-- admin-web/
|
|-- packages/
|   |-- contracts/
|   |-- domain/
|   |-- provider-sdk/
|   `-- provider-nanogpt/
|
`-- infra/
    `-- compose/
```

## Application Boundaries

### `apps/gateway-api`

Responsibilities:

- receive LLM requests
- select a provider
- execute through a provider adapter
- support streaming responses
- return normalized responses
- expose a thin OpenAI-compatible `/models` and `/chat/completions` facade for trusted internal callers without bypassing provider-sdk

This is the data plane.

### `apps/admin-api`

Responsibilities:

- admin and user authentication
- provider credential management
- settings and configuration management
- same-origin control-plane facade for protected `admin-web` browser calls
- future policy, quota, and routing administration

This is the control plane.

### `apps/admin-web`

Responsibilities:

- login
- user and provider management
- protected control-plane access through `admin-api` on the admin origin
- settings management
- future admin dashboards

Phase 1 frontend code must remain decomposable.

The current codebase already refactors the SPA toward:

- focused feature modules under `src/features/*`
- small hooks with explicit state ownership
- thin page-level orchestration
- stable test anchors for future end-to-end automation

## Shared Package Boundaries

### `packages/contracts`

Transport-level contracts shared across applications:

- request and response DTOs
- error payloads
- auth payloads
- frontend-backend API shapes
- media-generation transport contracts for asynchronous video workflows

### `packages/domain`

Pure domain concepts that are not tied to NestJS or React:

- provider identifiers
- capability models
- routing concepts
- execution context types
- media-generation concepts such as shared async job states and video model capability metadata

### `packages/provider-sdk`

Provider abstraction seam:

- adapter interfaces
- normalized provider result types
- shared provider execution contracts
- capability-oriented contracts for chat, model catalog, image generation, and image editing
- capability-oriented contracts for asynchronous video generation
- provider-owned model metadata for capability-specific constraints such as supported image aspect ratios, response formats, resolutions, output formats, quality presets, background modes, input fidelity, compression ranges, and request limits
- provider-owned video metadata for capability-specific constraints such as supported durations, aspect ratios, resolutions, frame-image support, passthrough parameters, and pricing hints
- reusable model-family metadata and validation that can be consumed by more than one transport adapter
- provider access configuration that can represent:
  - bearer-token providers such as `NanoGPT` and `OpenRouter`
  - endpoint-based providers such as `Ollama`

The seam should evolve by adding new capability contracts, not by teaching `gateway-api` provider-specific image or video endpoints or payload formats.

Current provider posture for the newest additions is intentionally mixed by capability:

- `Moonshot / Kimi` is integrated as an OpenAI-compatible text provider behind the shared text adapter seam
- `Augure` is implemented as an OpenAI-compatible text provider behind the shared adapter; credentialed QA remains pending
- `Z.ai` uses the shared OpenAI-compatible text path for chat, plus a provider-owned native image-generation path behind `packages/provider-zai`
- `Z.ai` model listing currently attempts `GET /models` even though that endpoint is not explicitly documented in the official API reference; the local image catalog therefore keeps a static fallback for known image models

### Provider Packages

Concrete provider implementations currently shipped in Phase 1:

- `packages/provider-nanogpt`
- `packages/provider-openrouter`
- `packages/provider-ollama`
- `packages/provider-groq`
- `packages/provider-google`
- `packages/provider-xai`
- `packages/provider-openai`
- `packages/provider-anthropic`
- `packages/provider-mistral`
- `packages/provider-deepseek`
- `packages/provider-moonshot`
- `packages/provider-augure`
- `packages/provider-zai`

Each package owns:

- request and response mapping
- streaming adaptation
- provider-specific integration logic
- provider-owned image model catalogs and defaults
- provider-scoped transport clients and capability handlers for image workflows
- provider-scoped transport clients and capability handlers for asynchronous video workflows where implemented

## Critical Architecture Rule

`gateway-api` must not depend directly on NanoGPT implementation details.

It must depend on the provider abstraction defined in `packages/provider-sdk`.

`packages/provider-nanogpt` is an implementation module behind that seam.

This is the most important boundary to preserve from the start.

## Early Domain and Contract Concepts

### Domain

- `ProviderId`
- `ProviderCapability`
- `ModelCapability`
- `StreamSupport`
- `GatewayRequestContext`

### Contracts

- `GatewayChatRequest`
- `GatewayChatResponse`
- `GatewayErrorResponse`
- `ProviderCredentialPayload`
- admin authentication payloads

## Provider Adapter Shape

```ts
export interface ProviderCapabilities {
  chat: boolean;
  modelCatalog: boolean;
  imageGeneration: boolean;
  imageEditing: boolean;
  videoGeneration: boolean;
}

export interface LlmProviderAdapter {
  readonly providerId: string;
  readonly capabilities: ProviderCapabilities;

  supportsStreaming(): boolean;

  listModels?(context: ProviderExecutionContext): Promise<ProviderModel[]>;

  chat(
    request: GatewayChatRequest,
    context: ProviderExecutionContext,
  ): Promise<GatewayChatResponse>;

  chatStream?(
    request: GatewayChatRequest,
    context: ProviderExecutionContext,
  ): Promise<ReadableStream>;

  generateImage?(
    request: GatewayImageGenerationRequest,
    context: ProviderExecutionContext,
  ): Promise<GatewayImageGenerationResponse>;

  editImage?(
    request: GatewayImageEditRequest,
    context: ProviderExecutionContext,
  ): Promise<GatewayImageGenerationResponse>;

  submitVideoGeneration?(
    request: GatewayVideoGenerationRequest,
    context: ProviderExecutionContext,
  ): Promise<GatewayVideoGenerationJob>;

  getVideoGenerationJob?(
    jobId: string,
    context: ProviderExecutionContext,
  ): Promise<GatewayVideoGenerationJob>;

  downloadVideoOutput?(
    jobId: string,
    outputIndex: number,
    context: ProviderExecutionContext,
  ): Promise<ReadableStream>;
}
```

The execution context passed through the seam may contain a provider access configuration rather than only a raw API key.

That access configuration can include:

- `apiKey`
- `baseUrl`
- provider-scoped headers when required

The first version does not need to be perfect.

It does need to:

- isolate provider-specific logic
- make additional capabilities possible without reshaping `gateway-api` around a single provider
- keep the gateway application clean

The seam now includes image generation, image editing, and provider-owned image catalogs.

The chat seam also now supports normalized multimodal message content for:

- plain text strings
- structured `text` content blocks
- structured `image_url` content blocks

That capability is owned by the shared seam so trusted OpenAI-compatible clients such as Open WebUI can send multimodal chat payloads without teaching `gateway-api` provider-specific attachment formats.

The gateway layer now also includes an OpenAI-compatible facade for trusted internal clients.

That facade is still part of the gateway boundary, not a provider package concern.

It exists to let protocol-oriented tools such as Open WebUI call the gateway while reusing the same identity, credential-resolution, routing, and provider-seam behavior.
For local development, that integration may use a shared compatibility API key plus a trusted forwarded user header.
For deployed environments, the trusted header must only be accepted from a bounded trust boundary such as a reverse proxy.

The first concrete implementations are:

- xAI Grok Imagine through `provider-xai`
- Google Nano Banana through `provider-google`
- OpenAI GPT Image through `provider-openai`

That capability now supports:

- prompt-based image generation
- prompt-based image editing
- reference images supplied as URLs or data URLs
- provider-defined image model metadata such as supported aspect ratios, response formats, resolutions, output formats, backgrounds, quality presets, input fidelity, compression ranges, and request limits
- future extension to additional providers without redefining the seam again

Current provider reality is capability-specific:

- `xAI Grok` image models support generation and editing
- `xAI Grok` now also exposes native asynchronous video generation behind `packages/provider-xai`
- `Google Gemini` image models support generation and editing
- `OpenAI GPT Image` supports generation and editing in the gateway through the shared seam
- `OpenRouter` supports image generation and image editing through the shared seam, with provider-owned catalog metadata and capability reuse for known model families
- chat-level image attachments are now preserved through the shared chat seam as normalized `image_url` blocks
- providers that do not yet implement multimodal chat consumption, such as `Anthropic Claude` and `Ollama`, reject chat image attachments explicitly rather than failing with an opaque transport error

## Persistence Strategy

Phase 1 uses:

- Postgres for users, roles, and encrypted provider credentials
- Redis or Valkey for token revocation, refresh rotation support, and similar short-lived operational state

This keeps durable identity and secret state out of ephemeral infrastructure while preserving simple operational behavior.

## Security Constraints

These rules apply from the scaffold stage:

- do not store JWTs in `localStorage`
- prefer `HttpOnly` cookie-based admin auth or an equally defensible approach
- do not rely long-term on weak gateway authentication conventions
- encrypt provider credentials at rest
- keep caller identity, user identity, and provider credentials clearly separated
- allow tenant-bound machine clients to authenticate as service principals
  without fabricating a human user; delegated/default users remain optional and
  separately attributable

The implementation may begin simply, but the boundaries must be sound from the beginning.

For OpenAI-compatible internal clients such as Open WebUI, the current security posture is:

- a shared compatibility API key can authenticate the client itself
- forwarded user email headers can be trusted only when the deployment boundary is controlled
- per-user provider credential resolution still happens in `gateway-api`
- this is identity correlation for inference traffic, not yet a full shared-session SSO story across all UIs
- public requests must not be able to supply or preserve trusted identity headers
- the Open WebUI deployment should strip untrusted identity headers at the public edge and inject them only from the trusted boundary
- for deployed environments, only Open WebUI should be public-facing when possible, while the OpenAI-compatible gateway facade remains on an internal path
- local and deployed Open WebUI profiles should stay explicitly separate so permissive lab settings do not drift into VPS deployments
- the long-term production direction is stronger identity correlation through OIDC, proxy-auth, or a comparable authenticated trust boundary, while keeping BYOK authority in `gateway-api`

## Recommended Execution Order

1. Create root workspace configuration.
2. Create foundational product and architecture documentation.
3. Create minimal shared packages.
4. Create minimal apps.
5. Create local infrastructure files.
6. Add CI-ready scripts and placeholders.

## Phase 2 Entry State

Phase 1 now ends with:

- authenticated admin and user control-plane flows
- encrypted provider credential management
- gateway request execution and streaming through the provider seam
- a role-aware SPA with mobile and desktop behavior
- feature-oriented UI modules with strong unit and component coverage
- CI enforcement for typecheck, build, and test

Phase 2 should build on this state rather than re-open foundational architecture decisions.

The current policy and limit posture is intentionally incremental:

- `tenant_policies` persists both immediately enforced and future-facing fields
- the gateway currently enforces request-per-minute, daily/monthly request count, monthly budget, monthly token total, and monthly image request count from the usage ledger
- prompt/response logging flags, retention, and max token fields are now modeled and editable but are not yet fully enforced everywhere in runtime behavior
- the current limiter is app-level and database-backed, not a distributed multi-instance rate limiter yet

The current Phase 2 seam expansion already includes image generation and image editing, with provider-owned model metadata available for UI constraints such as aspect ratio selection, output format, transparency/background handling, input fidelity, and compression controls.

The next capability slice after that is media-generation expansion for asynchronous video jobs, starting with OpenRouter Video, then NanoGPT Video, and preserving the same seam rule.

For the current NanoGPT video stabilization pass, image-to-video routability must stay conservative:

- expose `image-to-video` only when the normalized provider profile makes that mode explicit
- require known input semantics before treating a catalog entry as routable
- keep specialized variants such as motion-control, extend, edit, and lip-sync visible in the catalog if needed, but not routable through the current NanoGPT transport unless request mapping is explicitly implemented
- prefer provider-declared `supported_parameters.supported_modes`, then explicit provider metadata, and only use Kling-family heuristics as a last-resort fallback when NanoGPT does not return exploitable data
- treat Kling-family effective capabilities as the intersection of native family rules, provider live metadata, transport coverage, and gateway mapper coverage
- keep the current hardening pass at the native-foundation level only: model-family-capabilities owns shared Kling native specs and projection logic, while a native provider-kling route remains a follow-up

The current implementation now also includes:

- a canonical image provider catalog contract returned by `gateway-api`
- gateway-managed image asset upload for mobile-safe reference workflows
- persisted image job history with pagination at 10 jobs per page
- save and reuse flows for generated images through gateway-managed assets
- a consistent provider-internal image pattern across NanoGPT, OpenAI, xAI, Google, and OpenRouter: catalog, model policy, transport client, request mapper, response mapper, and generation/edit services where implemented
- OpenRouter image generation and image editing behind the same seam, using OpenRouter chat completions plus image-specific catalog and request mapping inside `provider-openrouter`
- provider-specific image work remaining behind `packages/provider-sdk`, not in `gateway-api`
- a first OpenAI-compatible integration path for Open WebUI through `GET /api/v1/openai/models` and `POST /api/v1/openai/chat/completions`
- trusted internal caller support that can correlate Open WebUI requests to existing gateway users by forwarded email header when explicitly configured

That provider-internal image pattern is now the expected reference for any new image-capable provider added behind `packages/provider-sdk`.

Public registration also includes tenant-aware email verification through the selected SMTP or MailerSend provider with short-lived, digest-only challenges. This is deliberately separate from account creation.

## Structured Evaluation Stabilization

Provider credentials have one canonical persistent source for PR-14 service
evaluation: the Gateway encrypted credential repository. The server-controlled
profile resolves provider and model, then a service-only caller resolves the
matching active `TENANT` credential. It never uses personal `USER` BYOK or a
provider API-key environment fallback. Platform credential ownership is
deferred; endpoint and timeout environment settings remain runtime
configuration rather than credential storage.

The bounded Evaluation Lab and the PGS service integration exercise one frozen
v1 evidence contract. They do not add policy decisions, capability mutation,
provider selection by callers, retries, or an additional authentication
protocol. Profile readiness is diagnostic metadata and does not invoke a model.

Execution is restricted to service-only integration clients and requires the
caller to repeat its expected tenant in `X-Lxp-Expected-Tenant-Id`; the Gateway
compares that value with the tenant authenticated from the key and fails closed
when it is absent or different. Evaluation Lab and PGS use separate clients and
keys. The profile deadline propagates through `provider-sdk` to the provider
transport, and an aborted request cannot emit success audit or usage telemetry.

## Chat reasoning capability hardening

Reasoning is modeled as an exact model-on-route capability, not inferred from a
provider or model name. Canonical requests are validated locally and translated
inside provider adapters. Legacy provider options remain migration inputs only.

Chat model catalogs now carry provider-API-sourced reasoning metadata when the
upstream catalog publishes it. Anthropic reads `capabilities.thinking`, NanoGPT
requests detailed model capabilities, OpenRouter reads its per-model `reasoning`
object, and Ollama supplements `/api/tags` with `/api/show`. Chat Lab uses this
metadata instead of model-name heuristics. An omitted capability remains
unknown unless an exact reviewed route identity supplies documented evidence;
it does not become either supported or unsupported by name inference.
The `admin-api` catalog used by Chat Lab applies the same reviewed capability
resolver as `gateway-api`. NanoGPT's documented exact GLM-5.3 routes combine
Z.ai model semantics with NanoGPT's supported request vocabulary; unreviewed
aliases and other aggregator routes retain their route-specific evidence.
ADR-016 defines the reviewed registry, runtime-route precedence, and evidence
requirements.
