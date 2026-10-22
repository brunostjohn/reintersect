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

- `src/lib/jobs/defineJob.ts` — job definition: id, payload schema, worker options, queue client.
- `src/lib/jobs/implementJob.ts` — attaches `run` and `onFinalFailure` to a definition and builds the worker layer.
- `src/lib/jobs/types.ts` — definition, payload, and scheduling types.
- `src/lib/jobs/externalServiceResilience.ts` — shared external-service resilience policy.
- `src/cronsList.ts` — declarative recurring-job registry.
- `src/jobDefinitionsList.ts` — every job definition; types scheduling and builds the queue clients.
- `src/jobsList.ts` — every implemented job; the worker consumes these.
- `src/services/cronScheduler.ts` — startup preservation, upsert, and stale reconciliation.
- `src/exports/services/backgroundJobs.ts` — backend scheduling capability.
- `src/testFixtures/backgroundJobs.ts` — scheduling fixture and test layer.

Do not rely on an inventory copied into this skill when the source can answer the question.

## Define and register a job

A job is two modules. The definition lives in `src/jobDefinitions/` and holds only what scheduling
needs; the backend and every test fixture import it, so it must stay light.

```ts
// src/jobDefinitions/recordUserSignupInMarketing.ts
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserSignupInMarketingDefinition = defineJob({
  id: "record-user-signup-in-marketing",
  payload: Schema.Struct({ userId: Schema.String }),
});
```

The handler keeps the job's path in `src/jobs/` and attaches `run` to the definition. Only the
worker loads it.

```ts
// src/jobs/recordUserSignupInMarketing.ts
import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { RecordUserSignupInMarketingDefinition } from "#jobDefinitions/recordUserSignupInMarketing";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

export const RecordUserSignupInMarketing = implementJob(RecordUserSignupInMarketingDefinition, {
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

Then add the definition to `src/jobDefinitionsList.ts`, export the job from `src/jobs/index.ts`, and
add it to `src/jobsList.ts`. `jobDefinitionsList.test.ts` fails if the two registries disagree, if a
job is built from a different definition object than the one scheduling uses, or if a definition
imports handler code (`#jobs/*` other than a `types` module, `#lib/jobs/index`, the worker, or the
AI and services barrels). Definitions may import schema and type modules, including domain ones,
but anything they import is loaded by the backend.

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

## Model-backed, row-scaled, and chained jobs

Apply these rules to any job that calls a model or classifier, writes rows in proportion to its
input, or reschedules itself. The chat import (`src/chatImport/`, one pipeline with Slack and
Discord adapters in `slack/` and `discord/`) is the reference implementation.

### No wall-clock timeouts on model calls

Never put `Effect.timeout`, `AbortSignal.timeout`, or an SDK `timeout` on a model or classifier
call. A timeout cannot tell a slow model from a dead connection, so it cuts off healthy long
answers. Stream long generations with `streamObject` from `#ai/streamObject` so their bytes keep
the socket alive; the only cut-off is Bun's fetch idle timer, which fires on a dead connection.
Retry with `withModelRetry(makeModelRetrySchedule({ base, delayCap, totalBudget }))` from
`src/ai/modelResilience.ts`: the schedule is exponential, capped, jittered, budgeted, and gated by
`TRANSIENT_MODEL_FAILURE` (429, 500, 502, 503, 504, 524 and 529, rate limits, connection resets,
and Transport or Decode errors). Bounds on the IO around a model call, such as reads, stay. See
"No timeouts on model calls" in `docs/architecture/ai.mdx`.

### Save each stage before using it

Persist every model or classifier stage output before the next step consumes it, tagged with the
request that produced it, and resume from the saved output on retry so a retry pays only for the
stage that failed. `runGroupingPipeline` (`src/chatImport/grouping/pipeline.ts`) saves the map,
naming, and escalation stages through `saveProposalDraft` into `ChatImportPrivate.proposalDraft`
with `proposalDraftRequest`; `loadProposalDraft` (`src/chatImport/proposalDraft.ts`) returns the
draft only for the current request and discards one that no longer decodes.

### Keep transactions constant-sized

No transaction grows with row count. Prisma's interactive transaction times out after 5 s by
default (P2028, "Transaction already closed"), so a per-row loop inside one fails on exactly the
largest inputs. Write row-scaled data as single bulk statements: `createMany`,
`createManyAndReturn`, `INSERT … ON CONFLICT`, or `UPDATE … FROM unnest($1::text[], …)` through
``db.$executeRaw(Prisma.sql`…`)``. Raw updates set `"updatedAt" = (now() AT TIME ZONE 'UTC')` explicitly so Zero syncs
the change. A transaction wraps a constant number of such statements; see
`src/chatImport/proposalApply.ts`, `foldWrite.ts`, and `promotionWrite.ts`. When one of those
statements touches many rows, pass an explicit `timeout` (the chat import uses 30 s, and 2 minutes
for a fold) instead of relying on the 5 s default.

Take row locks in one order everywhere: `Team` (`FOR NO KEY UPDATE`) first, then
`ChatImportChannel`, then `ChatArchiveMessage` rows sorted by id, then `ChatImport`. Never lock
`Team` after archive rows; a reversed order deadlocks against promotion and file commits.

### Give every job attempts, backoff, and a terminal path

`BackgroundJobs` enqueues with `attempts: 1` unless the caller passes more, so pass `attempts` and a
jittered `backoff` when scheduling (for example `CHAT_IMPORT_JOB_ATTEMPTS` and
`CHAT_IMPORT_JOB_BACKOFF` in `src/chatImport/constants.ts`). Every job also needs a terminal path
so its owning state cannot stay `running` forever: an `onFinalFailure` on the definition that marks
the track or record failed (`transitionTrack` to `failed`, or `failImport`, in
`src/chatImport/runState.ts`), or a sweep that restarts it.

The BullMQ job ID is `<definition id>-<idempotencyKey>`, and the worker retains completed and failed
jobs (`removeOnComplete` and `removeOnFail` in `src/lib/jobs/worker.ts`). BullMQ silently drops an
add whose ID is still retained, so a restart that reuses the original key does nothing. Restart with
a fresh key: `restartableKey(base, tick.restartKey)` in `src/chatImport/scheduler.ts` appends the
hour bucket from `sweepTick` (`src/chatImport/sweepTick.ts`), and a self-rescheduling hop uses
`continuationKey(base, step)`.

### Make self-rescheduling chains restartable

A chain that enqueues its own next hop must survive a lost hop. After each unit of work, persist a
cursor and touch the owning row's progress timestamp, so a later hop or a sweep restart resumes
where the last one stopped and the sweep can tell a stall from slow progress. Examples:
`ChatImport.extrasCursor` (`src/chatImport/slack/extras.ts`), `ChatImportExportPart.channelCursor`
(`src/chatImport/slack/messagePart.ts`), the Discord crawl's per-channel `historyCrawledAt`
(`src/chatImport/discord/crawl/`), and the activity probe's per-channel `activityProbedAt`
(`src/chatImport/slack/activityProbe.ts`). `src/chatImport/sweepRestarts.ts` reschedules tracks
whose `updatedAt` is older than `CHAT_IMPORT_TRACK_STALL_GRACE`, with the fresh-key rule above.

### Compute facts in code

Dates, counts, durations, and activity come from code and data, never from a model. Compute them
before the call and pass them in as facts, or attach them after the model answers. In the chat
import, the Slack activity sweep and probe (`src/chatImport/slack/activitySweep.ts`,
`activityProbe.ts`) count recent messages and their authors with Slack search, the Discord
snapshot samples each channel's newest messages, and
`packages/chat-import/src/grouping/activitySignal.ts` and `botFeeds.ts` turn those counts into the
only two verdicts that leave a channel out: proven inactive and app feed. The models only name
communities and suggest a circle for channels propagation could not place. A model answer never
skips a channel, and a failed or missing answer falls back to a deterministic name or best-fit
circle instead of failing the job.

### Time-box optional enrichment

When a job gathers evidence that improves a result but is not required for it, run it beside the
required work and close it on a signal, not on a fixed deadline. The Slack snapshot runs
`sweepActivity` concurrently with the member fetch and closes it `SLACK_ACTIVITY_SWEEP_GRACE` after
the fetch ends (`Effect.raceFirst` against a `Deferred`), keeps whatever the sweep reached, and
records how far it got (`activityCoveredSince` per channel, `ChatImport.activitySweptAt`). A later
job continues the work (`chat-import-probe-activity`), and consumers treat partial coverage as
unknown, never as a negative result. Pace third-party calls (`searchPace`), wait out a rate limit's
`Retry-After`, and never collapse a rate-limited read into an empty answer: the member fetch marks
`membersUnknown` instead of storing no members.

## Worker lifecycle and concurrency

`worker.ts` owns `Worker` construction through an Effect stream and `Effect.acquireRelease`.
Keep acquisition, close, tracing callbacks, and interruption in that adapter. A raw Promise is
appropriate only where BullMQ or tracing requires one; do not move job logic out of Effect.

The current worker default is `concurrency: 10` in `worker.ts`. Override it on a definition only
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
- Model and classifier calls have no wall-clock timeout and retry through `withModelRetry`.
- Stage outputs are saved before use; transactions wrap a constant number of bulk statements.
- Scheduling passes `attempts` and jittered `backoff`; the job has `onFinalFailure` or a sweep
  restart, and restarts use a fresh key.
- Self-rescheduling chains persist a cursor and a progress timestamp.
- Logs and spans contain safe identifiers only.
- Concurrency preserves semantics and external limits.
- Scheduling and worker failure behavior have focused tests.
