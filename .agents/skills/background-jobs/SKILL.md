---
name: background-jobs
description: Reintersect patterns for defining, registering, scheduling, running, retrying, and testing BullMQ jobs with Effect. Use for any change to apps/background-jobs or backend job scheduling.
---

# Background Jobs

The worker lives in `apps/background-jobs`. It uses BullMQ only at the queue adapter and keeps job
definitions, dependencies, retry policy, resource lifecycle, and tests Effect-native.

Use isolated fixtures for unit tests. When validation needs the live worker, backend, Redis, or
Postgres, reuse `pnpm stack start`, inspect host output with `pnpm stack tail`, and run
service-backed diagnostics through `pnpm stack exec --`; do not launch a second worker directly.

## Read these sources first

- `src/lib/jobs/createJob.ts` — job factory, worker stream, resource lifecycle, and defaults.
- `src/lib/jobs/types.ts` — definition, payload, and scheduling types.
- `src/lib/jobs/externalServiceResilience.ts` — shared external-service resilience policy.
- `src/cronsList.ts` — declarative recurring-job registry.
- `src/jobsList.ts` — complete registered job set.
- `src/services/cronScheduler.ts` — startup preservation, upsert, and stale reconciliation.
- `src/exports/services/backgroundJobs.ts` — backend scheduling capability.
- `src/testFixtures/backgroundJobs.ts` — scheduling fixture and test layer.

Do not rely on an inventory copied into this skill when the source can answer the question.

## Define and register a job

```ts
import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "@/lib/jobs";

export const RecordUserSignupInMarketing = createJob({
  id: "record-user-signup-in-marketing",
  payload: Schema.Struct({ userId: Schema.String }),
  run: Effect.fn("RecordUserSignupInMarketingJob.run")(function* ({ userId }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });
    yield* marketing.onboardUser({ user }).pipe(
      withExternalServiceResilience("Failed to record user signup", { userId }),
    );
  }),
});
```

Then export the definition from `src/jobs/index.ts` and add it to `src/jobsList.ts`. An unregistered
job has no worker or typed scheduling route.

Rules:

- Job IDs are stable kebab-case literals; exports are PascalCase and files are camelCase.
- Payloads are strict, minimal `Schema.Struct` values containing identifiers and required input,
  not entire ORM records or arbitrary objects.
- Put types in the nearest `types.ts` unless an `Options` type belongs directly above one
  non-service function.
- Define `run` with a named `Effect.fn`; use a generator only when sequencing Effects.
- Acquire services first, leave a blank line, then run the job workflow.
- Use `Effect.forEach`, `Effect.all`, Effect collections, `Match`, and `Option`; avoid mutable
  accumulators and nested Promise loops.
- Never include credentials, one-time codes, document bodies, signed URLs, or binary data in logs,
  span attributes, or job names.

## Failure and retry semantics

A failed job Effect must escape the worker processor so BullMQ records the attempt and applies its
configured retry policy. Logging is observation, not recovery:

```ts
yield* run(payload, mutationId).pipe(
  Effect.tapError((error) => Effect.logError("Job failed", { cause: error, jobId: job.id })),
  Effect.withSpan(`worker.${definitionId}.run`),
);
```

Do not end a worker-wide `catchAll` with `Effect.void` for a failure BullMQ must see. A deliberately
best-effort side effect needs a narrowly named log-and-ignore helper at that side-effect boundary,
not a catch around the whole job.

Queue adapters retry transient enqueue failures three times with bounded jitter. Each retry emits a
structured warning and increments `bullmq.enqueue.retry_count` on the enqueue span. Only the final
exhausted failure is logged as an error; it then propagates unchanged to the owning request or
deferred-effect boundary for error reporting.

Use `withExternalServiceResilience` for supported external integrations instead of rebuilding
retry loops in each job. The shared policy must remain:

- limited to classified transient failures;
- explicitly bounded by attempts or elapsed time;
- jittered;
- interruptible;
- observable without logging sensitive payloads;
- failure-preserving after the final attempt.

Do not stack an internal service schedule and BullMQ attempts without an explicit total-attempt
budget. Customer API create, update, and upload requests remain single-attempt by default; queue
retry behavior does not change that public contract.

## Worker lifecycle and concurrency

`createJob.ts` owns `Worker` construction through an Effect stream and `Effect.acquireRelease`.
Keep acquisition, close, tracing callbacks, and interruption in that adapter. A raw Promise is
appropriate only where BullMQ or tracing requires one; do not move job logic out of Effect.

The current worker default is `concurrency: 10` in `createJob.ts`. Override it on a definition only
with evidence from service limits, resource pressure, ordering, or measurements. Preserve semantic
ordering before parallelizing nested work.

BullMQ `jobId` can suppress a duplicate while that identifier remains represented in the queue. It
does not provide exactly-once execution: delivery may repeat after crashes or retries. Handlers
must tolerate at-least-once delivery through natural database constraints, transactional state
transitions, or operation-specific checks.

## Schedule from backend code

Acquire `BackgroundJobs` and schedule a registered literal ID with its inferred payload:

```ts
const backgroundJobs = yield* BackgroundJobs;

yield* backgroundJobs("record-user-signup-in-marketing", {
  payload: { userId },
});
```

The job ID selects both the compile-time payload type and the runtime payload encoder. Keep that
correlation intact so schema transformations are applied before BullMQ persists the job data.

- Schedule after the required durable state exists, or use the established Zero mutation bridge
  when visibility depends on the current transaction.
- Preserve causality: do not run dependent side effects concurrently merely because they are slow.
- Use stable job IDs for queue deduplication only when the operation defines a stable logical key.
- Do not claim queue deduplication makes the underlying side effect exactly once.
- Keep each BullMQ delivery as an independent trace. Do not put Sentry parent context in job data,
  and preserve `telemetry.omitContext` on every enqueue so requests, retries, and recurring runs do
  not become one long trace. Registered jobs may carry only the validated trace ID, span ID, and
  sampling flag needed for an OpenTelemetry span link from the Effect consumer span to its enqueue
  span. Construct autorun workers under OpenTelemetry's root context so their asynchronous loops
  cannot retain the acquisition or layer span. A layer may trace bounded worker acquisition, but
  never wrap its full lifetime or `Effect.never` in a span. Correlate across the queue with links,
  job identifiers, and mutation identifiers.
- The shared queue adapters report every enqueue failure to Sentry and apply their bounded,
  jittered retry schedule. This is distinct from BullMQ execution attempts because a failed enqueue
  has no Redis record to retry. Enqueue reports contain the job definition and a hash of the
  constructed BullMQ ID because callers may embed private values in idempotency keys. Payloads are
  never included, and the final queue error is returned unchanged after retries are exhausted.

## Schedule a job on a cron

Register the job normally, then add a typed entry to `src/cronsList.ts`. Use a stable scheduler ID,
the registry's declarative schedule helper, a minimal payload, and per-run retry options when the
operation is idempotent. The helper must derive both the Effect `Cron` value and BullMQ's pattern
from the same schedule inputs.

`CronSchedulerLive` preserves schedulers whose schedule and template configuration are unchanged
and upserts only absent or changed schedulers.
Never blindly upsert an unchanged BullMQ scheduler: its overriding upsert can replace an overdue
pending occurrence with the next future tick and defeat downtime catch-up. Reconciliation also
removes scheduler IDs that are no longer declared for each queue. Never bypass that stale sweep:
deleting, renaming, or moving a registry entry without reconciliation leaves the old Redis
scheduler active.

BullMQ owns timing and persists the next delayed run through worker restarts. The job retains
ordinary at-least-once execution and retry semantics. Scheduled jobs must therefore be idempotent,
and replicas must not add separate timer or deduplication coordination around
`upsertJobScheduler`.

Treat the registry as authoritative for the worker revision that reconciles it. A superseded
revision must not restart after a newer revision has reconciled, or the two registry versions can
remove and restore each other's schedules. Deployments that cannot guarantee that ordering need a
single deploy-time reconciliation owner with revision fencing.

Scheduled runs may create or update a Sentry Cron Monitor by sending inline configuration with the
real in-progress check-in. Never provision one by emitting an artificial successful check-in: it
records work that did not run and can change missed-run state. Use Sentry's authenticated Monitor
API or infrastructure-as-code when coverage must exist before the first scheduled execution.

One scheduled occurrence owns one Sentry check-in across its BullMQ retry budget. Persist the
check-in ID with the queued job before running the first attempt, leave it in progress after a
recoverable attempt failure, and finish it `ok` when any attempt succeeds or `error` only when the
attempt budget is exhausted. Report each failed attempt through ordinary errors, logs, and its own
trace; do not turn recoverable attempts into separate failed Cron occurrences.

Check-in ID persistence is part of starting a monitored cron attempt, not best-effort telemetry.
If that Redis update fails, close the check-in as an error and fail before running business logic so
an untracked attempt cannot escape. Cron registry backoffs are limited to BullMQ's fixed and
exponential strategies. An `UnrecoverableError` is terminal even when attempts remain; job
definitions do not receive the BullMQ `Job`, so they must not call `discard()` or add a custom `-1`
backoff path behind the registry's retry model.

Keep local monitor exercises in the registry's local-development subset, give them a monitor slug
that cannot collide with a deployed schedule, and mark only that cron metadata for local check-ins.
Never enable every deployed cron monitor in local development: Sentry monitor slugs are shared
project configuration and local check-ins would pollute production monitoring.

### Schedule conditionally after a Zero commit

At a Zero server-mutation boundary, compose the established post-commit bridge and predicate:

```ts
yield* backgroundJobs("queue-push-notification-dismissals", {
  payload: { userId, ids },
}).pipe(
  defer,
  Effect.when(() => shouldSchedule),
);
```

`defer` registers the scheduling Effect during the mutation and runs it only after the transaction
commits, so the predicate and the captured payload are evaluated in-transaction. Put it before
`Effect.when` and do not wrap the `yield*` in an imperative `if`.

When the contract explicitly makes a post-commit follow-up best effort, log and ignore only that
scheduling failure. Do not catch the durable mutation or the whole worker, and do not imply that a
committed write can be rolled back by a later scheduling failure.

## Test jobs and scheduling

Use `@effect/vitest`. For backend scheduling tests, provide `BackgroundJobsTestLayer`, acquire
`BackgroundJobsTest`, and inspect `getScheduledJobs`:

```ts
it.effect("schedules the refresh", () =>
  Effect.gen(function* () {
    const scheduled = yield* BackgroundJobsTest;

    yield* changeThatSchedulesTheJob;
    const jobs = yield* scheduled.getScheduledJobs;

    expect(jobs).toContainEqual(
      expect.objectContaining({
        jobId: "record-user-signup-in-marketing",
        payload: { userId },
      }),
    );
  }).pipe(Effect.provide(BackgroundJobsTestLayer)),
);
```

For worker behavior, test payload decode failures, modeled run failures, final failure propagation,
retry bounds, interruption, cleanup, and successful completion. Use fixture layers for external
services; never call real email, storage, search, billing, or analytics systems in unit tests.

## Completion checklist

- Definition exported and registered exactly once.
- Payload is strict and minimal.
- Effect remains intact until the BullMQ callback.
- Resources are scoped and worker close is guaranteed.
- Final failures escape to BullMQ.
- Retry policy is centralized, transient-only, bounded, and jittered.
- Logs and spans contain safe identifiers only.
- Concurrency preserves semantics and external limits.
- Scheduling and worker failure behavior have focused tests.
