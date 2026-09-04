# Product Analytics Specification

## Intent

Make product analytics a normal part of implementing user-observable outcomes while keeping
analytics privacy-safe, typed, deduplicated, and outside correctness-critical paths.

## Scope

In scope: event ownership, authoritative boundaries, safe properties, failure categorization,
typed registries, tests, and review expectations.

Out of scope: AI observability payloads, infrastructure metrics, logs, tracing, experimentation
design, dashboards, and warehouse modeling.

## Runtime Contract

- Identify the outcome and the decision it informs.
- Choose exactly one authoritative capture owner.
- Add typed properties and focused non-blocking tests.
- Exclude private content and unbounded values.

## Source And Evidence Model

Authoritative sources are the repository analytics registries, `AnalyticsService`, frontend
analytics wrapper, Zero post-commit bridge, and nearby outcome tests. Do not store customer data,
private URLs, credentials, or event payload samples containing real identifiers.

## Validation

- Validate skill structure with the repository skill validator.
- Review should-trigger and should-not-trigger examples when trigger language changes.
- Update the runtime rules when event ownership or analytics infrastructure changes.

## Known Limitations

This skill does not choose business KPIs or guarantee downstream delivery from PostHog.
