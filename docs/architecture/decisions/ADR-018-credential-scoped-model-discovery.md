# ADR-018 Credential-scoped model discovery

## Decision

Use authenticated provider listings as the source of model identities for xAI and Google. Provider adapters project documented constraints after discovery. The SDK keeps a bounded in-process snapshot per credential context, with a default 15-minute TTL. A successful refresh replaces the snapshot atomically. A partial failure preserves the preceding snapshot with unknown availability. Authentication and authorization failures invalidate the snapshot.

Provider visibility, documented operations, implemented execution, and inference authorization are independent. Google Cloud publisher metadata cannot prove that a project can invoke a model. Existing media execution policies and tenant credential resolution remain in the gateway.

## Rationale and consequences

The same adapters serve the gateway and control plane. In-process caching avoids a new infrastructure dependency and limits the lifetime of snapshots. Instances discover independently, and a restart clears the cache. Provider API versions may add metadata independently of gateway releases. Documented execution rules are revised as provider contracts change.

See [Multimodal provider configuration](../../api/multimodal-providers.md) for requests and supported workflows.
