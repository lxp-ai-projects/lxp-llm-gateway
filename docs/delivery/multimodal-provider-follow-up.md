# Multimodal provider follow-up roadmap

This roadmap follows PR #34. The existing Provider SDK, tenant policy, credential resolution, media jobs and storage contracts are the implementation boundaries.

## 1. OAuth refresh and ADC

Add explicit credential configuration for refreshable Google access. Keep OAuth refresh material in the existing encrypted credential store. Bind ADC or workload identity to an explicit tenant configuration and protect it from user credential fallback. Select Developer API key versus Cloud access using an explicit credential environment. Include rotation, concurrent refresh, revoked identity, IAM denial, redaction, and two-tenant tests before enabling the paths.

## 2. Nano Banana 3 Interactions

Add a tenant- and principal-owned conversation handle using the gateway persistence layer. Keep upstream interaction IDs server-side and bind the handle to its project and credential environment. Extend the current generation contracts for multi-turn editing and cover authorization, expiration, reset, interrupted requests, and retry behavior with mocked responses and PostgreSQL integration checks.

## 3. Native raster layers

Map Google raster layer outputs to ordered assets with MIME type and layer role. Validate per-layer and total output limits and carry the same storage prefix authorization through delivery. Ensure layer usage is attributed to one gateway request. Preserve raster decomposition and editable SVG as distinct operations.

## 4. Operational verification

Exercise recovery across credential rotation and interrupted video submission. Add real PostgreSQL checks for row-lock ordering, scoped asset persistence and accounting, and opt-in provider smoke tests approved by the owner. Extend catalog diagnostics to carry freshness and model authorization uncertainty through the specialized media selectors.

Before release, verify enforced network egress for remote image inputs and bind
each outbound connection to the public destination that passed DNS validation
if the deployment lacks that egress control. Keep the address check and
redirect handling in the existing shared remote-media transport.
