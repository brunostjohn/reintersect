---
name: background-jobs
description: Reintersect patterns for defining, registering, scheduling, running, retrying, and testing BullMQ jobs with Effect. Use for any change to apps/background-jobs or backend job scheduling.
---

# Background Jobs

The worker lives in `apps/background-jobs`. It uses BullMQ only at the queue adapter and keeps job
definitions, dependencies, retry policy, resource lifecycle, and tests Effect-native.

## Read these sources first

- `src/lib/jobs/createJob.ts` — job factory, worker stream, resource lifecycle, and defaults.
- `src/lib/jobs/types.ts` — definition, payload, and scheduling types.
- `src/lib/jobs/externalServiceResilience.ts` — shared external-service resilience policy.
- `src/jobsList.ts` — complete registered job set.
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

- Schedule after the required durable state exists, or use the established Zero mutation bridge
  when visibility depends on the current transaction.
- Preserve causality: do not run dependent side effects concurrently merely because they are slow.
- Use stable job IDs for queue deduplication only when the operation defines a stable logical key.
- Do not claim queue deduplication makes the underlying side effect exactly once.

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
