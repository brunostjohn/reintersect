---
name: product-analytics
description: Reintersect product analytics conventions for user-observable outcomes. Use when implementing, changing, reviewing, or testing a user-facing workflow, success state, terminal failure, funnel, or adoption signal, including choosing frontend versus backend ownership and safe event properties.
---

# Product Analytics

Instrument user outcomes without making analytics part of the product's correctness path.

## Decide whether and where to capture

1. Name the user-observable outcome and the product decision the event will inform.
2. Prefer the authoritative backend or worker boundary for committed outcomes.
3. Use frontend capture only for UI-local intent or failures the backend cannot observe.
4. Capture a terminal failure only when its closed category informs recovery or prioritization.
5. Do not add an event for a pure refactor, retry, mount, cache write, or invisible implementation
   step. State the reason in the handoff when a user-facing change intentionally needs no event.

## Non-negotiable rules

- Add the event and exact property shape to the owning typed registry before calling `capture`.
- Use snake_case event names that describe the completed outcome, not the clicked control.
- Capture success only after durable state commits or the externally visible action succeeds.
- Give one outcome one owner. Never emit equivalent browser and server success events.
- Keep analytics delivery non-blocking and test that its failure cannot fail the product action.
- Use stable identifiers, counts, booleans, durations, and closed categorical values.
- Never include message or document content, prompts, filenames, filesystem or object paths,
  signed URLs, credentials, checksums, tokens, or raw exception text.
- Avoid unbounded free-form strings. Convert failures, sources, modalities, and states to closed
  categories at the owning boundary.

## Repository boundaries

| Outcome | Owner |
| --- | --- |
| UI intent or browser-only failure | `apps/dashboard/src/lib/analytics/types.ts` and `$lib/analytics` |
| Authenticated durable outcome | `packages/effect/src/services/analytics/types.ts` and `AnalyticsService` |
| Zero mutation outcome | backend override with `defer(...)` after the transaction commits |
| Worker-owned external outcome | worker service after the external action and durable rows succeed |

## Tests and handoff

- Assert the event name, subject, stable identifiers, and closed properties.
- Assert retries do not duplicate a terminal event.
- Assert analytics failure leaves the product outcome unchanged.
- Confirm sensitive and unbounded values are absent.
- In the handoff, list added or changed outcome events, or explain why none apply.
