# Multimodal provider configuration

## Discovery

Use the existing authenticated `GET /api/v1/models?providerId=xai` or `providerId=google`. Append `refresh=true` to request a refresh. Optional `inputModality`, `outputModality`, and `operation` filters match explicit metadata. Unknown values are omitted from filtered results. The `discovery` object provides source, refresh time, stale state, and any provider-reported version and modality fields. `executableOperations` describes adapter implementation. Tenant policy, project access, and upstream authorization still apply at invocation.

xAI uses its general, language, image, and video lists. Google Developer API uses its native paginated models endpoint. A Google Cloud credential selects the paginated Model Garden publisher catalog. Publisher entries carry unknown inference availability.

`MODEL_DISCOVERY_TTL_MS` defaults to `900000`. Snapshots isolate tenant, principal, endpoint and credentials. Each adapter bounds simultaneous refreshes. Use the returned `stale` and `availability` fields to distinguish a prior snapshot from fresh visibility.

A discovery request evicts its snapshot when a refresh receives HTTP 401 or 403. Credential rotation selects a new cache key. A successful cached listing can outlive the upstream token until the next refresh. The catalog is advisory and requests still pass through the gateway's execution policies and upstream authorization. The dedicated image and video catalogs show adapter-supported controls. Use the general model API for discovery freshness and supported versus executable operations. Newly listed xAI language models can use the existing chat adapter. Newly listed media models need supported execution constraints before the gateway enables their media routes.

When tenant policy sets a duration or resolution cap, supply the corresponding
parameter explicitly. Operations with provider-determined dimensions or
duration require a policy that permits those unknown dimensions.

## xAI

Store a normal xAI API token through the existing BYOK credential flow. Submit to `POST /api/v1/videos/generations` and poll `GET /api/v1/videos/jobs/{jobId}`. Use a unique `idempotencyKey` per logical generation and retain the gateway job ID. The existing video asset route serves materialized output when the gateway has ingested it.

```json
{
  "providerId": "xai",
  "model": "grok-imagine-video-1.5-lite",
  "idempotencyKey": "creative-shot-001",
  "prompt": "A wide shot of sun rising over a mountain lake",
  "durationSeconds": 8,
  "aspectRatio": "16:9",
  "resolution": "1080p",
  "generateAudio": false
}
```

| Mode | Video 1.5 | Video 1.5 Lite | Legacy Video |
| --- | --- | --- | --- |
| Text or single-image generation | 480p, 720p, native 1080p | 480p, 720p, upscaled 1080p | 480p, 720p |
| Reference generation | Up to 14 images and 720p | Unavailable | Up to 7 images, 10 seconds and 720p |
| Preset voices and pinned frames | Up to 3 voice IDs and 4 interior keyframes | Unavailable | Unavailable |
| Edit or extend existing video | Unavailable | Unavailable | `edit-video` or `extend-video` |

For Video 1.5 only, use the normalized `frameImages` field for first or last frame inputs and `providerOptions.xai.keyframes` for `{imageUrl, timestampSeconds}` entries. Use `providerOptions.xai.presetVoiceIds` for preset voices, and `providerOptions.xai.videoUrl` for legacy editing or extension. User-supplied audio files require separate upstream partner access and are outside the current gateway contract. Upstream expiration appears as a failed gateway job with the provider status preserved. Upstream media URLs are temporary.

The lab reads `multiImageLimits` from the selected model and blocks invalid duration and resolution choices when a second image is added. The gateway requires a prompt even where the native API allows omission. Interior keyframes must occupy distinct one-third-second slots inside the clip. Legacy edit accepts MP4 sources up to 8.7 seconds. Extension accepts 2–15 second sources and adds 2–10 seconds (default 6). The provider checks the source codec and duration. Under tenant caps, edits with unknown source dimensions or duration are rejected. Remote inputs require public HTTPS on port 443. Use unique nonblank idempotency keys of at most 200 characters. A replay of a provider rejection with HTTP 400 preserves that response.

A job's `canCancel` field is true only for nonterminal jobs with a provider ID and cancellation adapter. xAI has no enabled cancellation adapter. A cancellation attempt returns HTTP 400 and leaves the job intact. Detail and history reads share a limit of 120 provider polls per job. Each due poll reserves an attempt before contacting the provider. Overlapping reads return the current state during the reservation. It lasts at least two minutes and covers the configured provider status timeout plus 30 seconds to apply the result. An interrupted attempt still counts. The gateway backs off on 429 and 5xx responses. Poll 120 can complete successfully. A still-pending result at that limit marks the job failed. Promptly ingest temporary results by continuing status reads. The [release checklist](../delivery/pr34-video-release.md) includes storage migration, egress and an opt-in smoke plan.

Single-image generation inherits the input aspect ratio. Video Lab omits that control for a single xAI reference. Use the API for advanced conditioning, preset voices, editing and extension. If a submission has an ambiguous outcome, use the same idempotency key to retrieve the original gateway record and check provider history before submitting again. Only nonterminal jobs with a recorded provider request ID resume polling when read. Once the polling limit marks a job failed, later reads cannot retrieve a late provider result, even with a provider request ID. Reconcile these failures and ambiguous submissions without an ID manually. A temporary DNS failure during input validation before submission allows a retry with the same key.

## Google Cloud

For legacy Gemini Developer API usage, continue storing the Gemini API key as the Google token. For Nano Banana 3, store a Google Cloud OAuth access token for the selected user or tenant credential. Set that credential's base URL to `https://aiplatform.googleapis.com/v1/projects/PROJECT_ID/locations/global`. The credential principal needs Gemini platform inference access and the applicable Cloud Storage permissions. Refresh the stored access token through your credential provisioning process before it expires. Runtime ADC and OAuth refresh are outside the current integration.

The resolved Google credential selects one API environment for the request. Switch the effective credential to move between Developer API models such as the existing Nano Banana Pro integration and Nano Banana 3. Google Cloud HTTP 401 requires credential replacement. HTTP 403 may indicate model or bucket permission. Stored xAI and Google BYOK destinations require official HTTPS provider hosts.

Use `POST /api/v1/images/generations` or `POST /api/v1/images/edits` with the model `gemini-nano-banana-3`. The edits route accepts existing image references. Optional `providerOptions.google` fields select a Cloud Storage mask, base image index, video input, direct upsampling, editable SVG, or output destination. 4K, 8K, and SVG output require a Cloud Storage prefix in this gateway. Set the credential API's `googleCloudStoragePrefixes` field to the approved prefixes, for example `["gs://example-creative-assets/renders/"]`. The response returns a `storageUri` per stored image. The caller uses its own Google Cloud permissions to read those objects.

```json
{
  "providerId": "google",
  "model": "gemini-nano-banana-3",
  "prompt": "A transparent cutout of a ceramic lamp",
  "resolution": "8K",
  "background": "transparent",
  "outputFormat": "png",
  "providerOptions": {
    "google": { "outputUriPrefix": "gs://example-creative-assets/renders/" }
  }
}
```

Custom size strings such as `1536x768` are exclusive with `aspectRatio`. Masks pin the output dimensions to the base image. Use `task: "UPSCALE"` with image inputs and a 2K, 4K, or 8K target, or `task: "SVG_LAYERING"` with Cloud Storage delivery. The upstream call uses native GenerateContent. Stateful Interactions workflows and raster layer decomposition are pending.

Image Lab offers inline delivery. Cloud Storage results are returned to the API caller and retained in image history under `providerMetadata.storageOutputs` as index, URI and MIME type. Only materialized gateway assets appear in `images`. Use the API for storage-backed 4K, 8K, and SVG workflows and keep the returned references. See the [follow-up roadmap](../delivery/multimodal-provider-follow-up.md) for the remaining authentication and editing capabilities.

To permanently remove an image generation from the gateway, call `DELETE /api/v1/images/jobs/{jobId}` with the owning user's session in the active tenant. It returns `{"deleted":true}` and removes the history entry and its stored image outputs. Cloud Storage objects remain under the caller's control.

Provider references are the [xAI video overview](https://docs.grok.com/developers/model-capabilities/video/overview), [xAI discovery reference](https://docs.grok.com/developers/rest-api-reference/inference/models), [Google model discovery](https://ai.google.dev/api/models), and [Nano Banana 3 developer guide](https://docs.cloud.google.com/gemini/platform/models/guides/gemini-nano-banana-3).
