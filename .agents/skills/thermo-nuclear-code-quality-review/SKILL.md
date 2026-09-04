---
name: thermo-nuclear-code-quality-review
description: Conduct an adversarial, review-only maintainability audit of a branch or working-tree change. Use for thermo-nuclear reviews, harsh code-quality audits, cross-cutting architecture reviews, giant files, or Effect-first convention checks.
---

# Thermo-Nuclear Code Quality Review

This skill is review-only. Inspect, test, and report; do not edit production files, apply fixes,
stage changes, or widen scope unless the user separately asks for implementation.

The goal is not maximum criticism. It is a small set of evidence-backed findings that expose
structural mistakes, semantic regressions, and avoidable complexity before they become permanent.

## Establish the review target

1. Read root `AGENTS.md` and the skills for every subsystem touched.
2. Inspect `git status --short`, the current branch, recent commits, and the requested comparison.
3. Use the user-specified base when provided. Otherwise identify the merge base with the actual
   target branch; do not guess from a branch name.
4. Include tracked, staged, unstaged, and relevant untracked files. Distinguish pre-existing dirty
   work from the reviewed change when evidence permits.
5. Read nearby canonical code before judging an abstraction or convention.

If the target remains ambiguous after inspection, ask for the exact commit, branch, or PR. Do not
review a convenient substitute.

## Review order

Review in this order so aesthetic suggestions never hide correctness problems:

1. Semantic correctness, authorization, data integrity, and failure behavior.
2. Lifecycle, interruption, transaction, ordering, and side-effect ownership.
3. Package and abstraction boundaries.
4. Type precision and error semantics.
5. Structural simplicity, decomposition, and legibility.
6. Performance and concurrency only after semantic independence is proven.
7. Product analytics for changed user outcomes: missing ownership, client/server duplication,
   premature success capture, unbounded properties, and privacy-unsafe payloads.

Never recommend parallelization solely because two calls look independent. First prove they do not
encode causality, transaction visibility, rate limits, notification ordering, or partial-failure
semantics.

## MVP proportionality gate

Calibrate every finding to the product's current stage, traffic, explicit guarantees, and observed
failure modes. An MVP still requires correctness on reachable paths, authorization, data integrity,
and honest failure behavior. Product stage never excuses a concrete regression.

Classify each candidate before reporting it:

- **Current correctness:** an observed failure or a reachable code path that violates current
  semantics, authorization, data integrity, ordering, or resource ownership. Report normally.
- **Near-term reliability:** a plausible failure under current architecture or usage with a bounded,
  proportionate fix. Report only when the evidence and present impact justify its severity.
- **Future-scale architecture:** protection against traffic, topology, delivery guarantees, or
  operational requirements the product does not currently have. Do not report this as a finding;
  mention it only as an explicitly deferred trigger when it materially helps future review.

Do not infer exactly-once delivery, cross-service atomicity, multi-region coordination, or similar
guarantees merely because a side effect follows a transaction. Do not recommend an outbox, workflow
engine, distributed lock, lease protocol, bespoke scheduler, or deep concurrency machinery without
at least one of:

- a current contract that requires the stronger guarantee;
- a reproduced or production-observed failure;
- persisted data or deployed consumers that make loss or duplication unsafe;
- measured load or contention showing the simpler design has reached its limit;
- an imminent requirement already established by the originating spec.

Prefer the smallest reliable design for the present system: direct sequencing, existing Effect
resource and concurrency primitives, bounded retries where semantically safe, and ordinary BullMQ
jobs. When deferring hardening, name the concrete scale, guarantee, topology, or incident that should
trigger reconsideration. “This could fail at scale” is not evidence.

## Structural bar

Production files should target 200 lines. Treat 201–400 lines as a decomposition review and more
than 400 as a presumptive blocker for new or materially expanded production code. Generated files
and tests are exempt from the numeric gate, not from maintainability review.

Backend files under `apps/backend/src/routes/` are a deliberate co-location exception: one static
HTTP resource group may exceed the numeric gate so its handlers remain together. Review these by
composition rather than raw length. Handler bodies should be linear orchestration over smaller
domain operations; long readable query expressions are acceptable, while mixed resources, embedded
utilities, repeated transformations, and nested control flow remain blockers.

When a touched file exceeds the gate:

- measure its baseline and the reviewed delta;
- identify cohesive responsibilities that can move behind explicit boundaries;
- prefer deleting concepts and branches over splitting one tangled function into arbitrary files;
- reject a “temporary” exception unless it has evidence, an owner, a cap, and a removal condition.

Do not punish an unrelated pre-existing oversized file as though the current diff created it. Do
block growth that deepens the problem without a compelling reason.

## What to challenge aggressively

- Ad-hoc branches, nullable modes, flags, or compatibility paths scattered across shared flows.
- Compatibility code without evidence of deployed consumers or persisted data.
- Promise workflows inside Effect-owned services, manual retries, unscoped resources, and swallowed
  failures.
- Broad `catchAll`/`mapError` translations that erase semantic tags or defects.
- Mutable accumulators and nested loops where Effect collections, `Match`, or `Option` clarify the
  model.
- Thin wrappers, identity helpers, service factories returning `Effect.gen`, curry-only decoder
  aliases, detached one-use RPC handlers, pass-through workflow executors, avoidable event-handler
  IIFEs, and other abstractions that add names without removing complexity.
- Test-only implementation exports created to bypass the registered production boundary.
- Tests that bypass a registered RPC or layer boundary by calling an extracted implementation
  helper created only for the test.
- Manual Promise queues, operation IDs, stale-operation tokens, or duplicated async state machines
  adjacent to TanStack queries and mutations.
- A renamed or slightly reshaped version of an abstraction the user explicitly rejected, without
  new evidence that changes the underlying tradeoff.
- Zero-argument `Effect.fn` wrappers, service arguments that replace normal environment acquisition,
  and explicit return types or casts that TypeScript does not require.
- Detached `make…Service()` Effects passed into `Effect.Service` options instead of inline service
  construction and lifecycle ownership.
- Types hidden in giant service files, unsafe casts, `any`, avoidable `unknown`, and optional fields
  that obscure required invariants.
- Feature logic in the wrong package or duplicated instead of using the canonical helper.
- Dynamic route registration, mixed resource handlers, or infrastructure utilities embedded in
  route files. Do not demand one file per handler merely to satisfy a line count.
- Raw IO, time, environment, filesystem, or retry logic where an Effect service/operator exists.
- Partial persistence and side effects whose settlement semantics violate a current guarantee. Do
  not assume exactly-once or atomic delivery requirements that the MVP has not established.
- Secrets, documents, URLs, binary data, or credentials in logs and errors.

Search for a “code-judo” move: a change in ownership or model that deletes branches, layers, and
special cases. A refactor that merely redistributes, renames, or slightly reshapes the same
conceptual load—including an abstraction the user already rejected—is not enough.

## Cross-cutting changes

A new package, service, API, or change spanning three or more architectural modules requires an
independent adversarial audit. Use a separate read-only agent with a bounded target and ask it to
look specifically for:

- boundary leaks and duplicated ownership;
- Effect-to-Promise escapes;
- semantic error collapse;
- unsafe authorization or concealment;
- retry, interruption, and resource-lifecycle mistakes;
- file-size and composition problems;
- accidental compatibility or public-surface expansion.

Reconcile its evidence yourself. Do not copy findings you cannot verify.

## Verification

Run the narrowest checks that validate each suspected issue. Tests passing do not clear a
maintainability finding, and a style preference is not a finding without a concrete cost.

For each finding, provide:

- severity and a concise title;
- the smallest useful file and line range;
- the violated invariant or observable failure;
- evidence that the invariant and impact apply to the current product rather than a hypothetical
  future scale;
- why the current structure causes it;
- the smallest proportionate direction that fixes the current problem without importing unneeded
  infrastructure or guarantees;
- relevant test or typecheck evidence.

Order findings by severity, then architectural leverage. Do not flood the review with cosmetics.
If there are no findings, say so directly and name any material verification gaps or residual risks.

## Approval bar

Do not approve while the change has a credible semantic regression, boundary leak, lifecycle bug,
unjustified file above the gate, swallowed failure, compatibility branch without evidence, or clear
opportunity to delete substantial incidental complexity. Working code is necessary, not sufficient;
the result must also be coherent for the next human reader. Do not withhold approval for speculative
future-scale hardening that fails the MVP proportionality gate.
