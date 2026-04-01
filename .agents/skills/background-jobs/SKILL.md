---
name: background-jobs
description: Background job patterns for Reintersect using BullMQ and Effect-TS. Use when creating, modifying, or debugging background jobs, job scheduling, or the job worker system.
version: 1.0.0
---

# Background Jobs Skill

This skill covers the background job system in Reintersect, built on BullMQ with Effect-TS integration.

## Architecture Overview

```
apps/background-jobs/
├── src/
│   ├── index.ts                 # Main entry point, starts all workers
│   ├── jobsList.ts              # Registry of all jobs
│   ├── layers.ts                # MainLive layer with shared services
│   ├── runtime.ts               # Effect ManagedRuntime
│   │
│   ├── jobs/                    # Job implementations
│   │   ├── index.ts             # Re-exports all jobs
│   │   ├── utils.ts             # Shared utilities
│   │   └── *.ts                 # Individual job files
│   │
│   ├── lib/jobs/                # Job infrastructure
│   │   ├── createJob.ts         # Core job factory
│   │   └── types.ts             # TypeScript interfaces
│   │
│   └── exports/                 # Public API for backend
│       └── services/
│           └── backgroundJobs.ts # BackgroundJobs service
```

## Creating a Job

Jobs are defined using the `createJob` factory function.

### Basic Job Definition

```typescript
// apps/background-jobs/src/jobs/myJob.ts
import { Effect, Schema } from "effect";
import { createJob } from "@/lib/jobs";

export const MyJob = createJob({
  id: "my-job",  // Unique identifier, kebab-case
  payload: Schema.Struct({
    userId: Schema.String,
    action: Schema.String,
  }),
  run: Effect.fn("MyJob.run")(function* ({ userId, action }) {
    // Access services
    const db = yield* PrismaService;
    
    // Add observability
    yield* Effect.annotateCurrentSpan({ userId, action });
    yield* Effect.log(`Processing job for user ${userId}`);
    
    // Business logic
    yield* db.user.update({
      where: { id: userId },
      data: { lastAction: action },
    });
  }),
});
```

### Job with Retry Logic

```typescript
import { Duration, Effect, Schedule, Schema } from "effect";
import { Resend } from "@reintersect/effect/services";
import { createJob } from "@/lib/jobs";

export const SendVerificationOTP = createJob({
  id: "send-verification-otp",
  payload: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
  }),
  run: Effect.fn("SendVerificationOTPJob.run")(function* ({ email, otp }) {
    const resend = yield* Resend;

    yield* Effect.annotateCurrentSpan({ email, otp });
    yield* Effect.log(`Sending verification OTP to ${email}`, { email, otp });

    yield* resend.emails
      .send({
        from: "Reintersect <hello@reintersect.com>",
        to: email,
        subject: `Your login code for Reintersect is ${otp}.`,
        react: createLoginCodeEmail({ validationCode: otp }),
      })
      .pipe(
        Effect.retry(Schedule.exponential(1000)),  // Exponential backoff
        Effect.timeout(Duration.seconds(20)),       // 20 second timeout
        Effect.onError((error) =>
          Effect.logError(`Failed to send OTP to ${email}`, { cause: error }),
        ),
      );
  }),
});
```

### Job with Mutation ID (Zero Integration)

Jobs can receive a `mutationId` from Zero transactions for coordination:

```typescript
export const CreateAISummaryAndNotify = createJob({
  id: "create-ai-summary-and-notify",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    userId: Schema.String,
    orgId: Schema.String,
  }),
  run: Effect.fn("CreateAISummaryAndNotify.run")(function* (
    { teamId, postId, userId, orgId },
    mutationId,  // Optional mutation ID from Zero
  ) {
    // Wait for the mutation to be visible if mutationId provided
    if (Option.isSome(mutationId)) {
      yield* awaitMutation(mutationId.value);
    }
    
    // Process the job
    // ...
  }),
});
```

## Registering Jobs

Add new jobs to `apps/background-jobs/src/jobsList.ts`:

```typescript
import {
  AddCommentToMeilisearch,
  CreateAISummaryAndNotify,
  MyNewJob,  // Add import
  SendVerificationOTP,
} from "./jobs";

export const jobs = [
  AddCommentToMeilisearch,
  CreateAISummaryAndNotify,
  MyNewJob,  // Add to array
  SendVerificationOTP,
] as const;

export type Jobs = (typeof jobs)[number];
export type JobLayers = Jobs["layer"];
export type JobIds = Jobs["id"];
```

## Scheduling Jobs (from Backend)

Use the `BackgroundJobs` service to schedule jobs from the backend:

```typescript
// In a server mutator or API handler
import { BackgroundJobs } from "@reintersect/background-jobs";

const createPost = defineServerEffectMutator(
  Schema.Struct({ id: Schema.String, teamId: Schema.String }),
  Effect.fn("post.create.server")(function* ({ args, ctx }) {
    const schedule = yield* BackgroundJobs;
    
    // Create the post first
    const tx = yield* TransactionService;
    yield* tx.mutate.post.insert({ /* ... */ });
    
    // Schedule background job
    yield* schedule("create-ai-summary-and-notify", {
      payload: {
        teamId: args.teamId,
        postId: args.id,
        userId: ctx.userId,
        orgId: ctx.orgId,
      },
      idempotencyKey: args.id,  // Prevents duplicate jobs
    });
  }),
);
```

### Schedule Options

```typescript
yield* schedule("job-id", {
  payload: { /* job-specific data */ },
  idempotencyKey: uniqueId,  // Optional: prevents duplicates
  delay: 5000,               // Optional: delay in ms
  priority: 1,               // Optional: job priority
});
```

## Job Payload Schema Patterns

### Required Fields

```typescript
payload: Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
})
```

### Optional Fields

```typescript
payload: Schema.Struct({
  userId: Schema.String,
  metadata: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
})
```

### Union Types

```typescript
payload: Schema.Struct({
  action: Schema.Union(
    Schema.Literal("create"),
    Schema.Literal("update"),
    Schema.Literal("delete"),
  ),
  resourceId: Schema.String,
})
```

## Available Services in Jobs

Jobs have access to services from `MainLive`:

| Service | Import | Usage |
|---------|--------|-------|
| `PrismaService` | `@reintersect/database` | Database operations |
| `RedisClientService` | `@reintersect/effect` | Redis operations |
| `Resend` | `@reintersect/effect/services` | Email sending |
| `S3` | `@reintersect/effect/services` | File storage |
| `Meilisearch` | `@reintersect/effect/services` | Search indexing |
| `Stripe` | `@reintersect/effect/services` | Payment processing |

## Utilities

### awaitMutation

Wait for a Zero mutation to be visible before processing:

```typescript
import { awaitMutation } from "@/jobs/utils";

// In a job's run function
if (Option.isSome(mutationId)) {
  yield* awaitMutation(mutationId.value);
}
```

## BullMQ Configuration

Jobs use these default BullMQ settings:

```typescript
{
  connection: redisClient.getConnection,
  removeOnComplete: { count: 1000 },  // Keep last 1000 completed
  removeOnFail: { count: 5000 },      // Keep last 5000 failed
  concurrency: 50,                     // 50 concurrent jobs per worker
}
```

## Job Data Envelope

Jobs receive data wrapped in a `WorkerData` envelope:

```typescript
interface WorkerData<Fields> {
  payload: Schema.Schema.Type<Schema.Struct<Fields>>;
  id: string;              // Unique job instance ID
  timestamp: number;       // Enqueue timestamp
  sentryTrace: string;     // Distributed tracing
  sentryBaggage: string;   // Tracing baggage
  jobId: string;           // Job definition ID
  mutationId?: string;     // Optional Zero mutation ID
}
```

## Testing Jobs

Use the test layer from `@reintersect/background-jobs/test`:

```typescript
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";

describe("post creation", () => {
  it.effect("schedules AI summary job", Effect.fn(function* () {
    const scheduledJobs: ScheduledJob[] = [];
    
    // Run mutation with test layer
    yield* createPost({ /* args */ }).pipe(
      Effect.provide(BackgroundJobsTest.layer({
        getScheduledJobs: Effect.sync(() => scheduledJobs),
      })),
    );
    
    // Assert job was scheduled
    expect(scheduledJobs).toContainEqual(
      expect.objectContaining({
        jobId: "create-ai-summary-and-notify",
        payload: expect.objectContaining({ postId: "..." }),
      }),
    );
  }));
});
```

## Naming Conventions

| Entity | Convention | Example |
|--------|------------|---------|
| Job ID | `kebab-case` | `"send-verification-otp"` |
| Job export | `PascalCase` | `SendVerificationOTP` |
| Effect span | `PascalCase` + `.run` | `"SendVerificationOTPJob.run"` |
| File name | `camelCase.ts` | `sendVerificationOTP.ts` |
| Queue name | Auto-generated | `"background-jobs#job-{send-verification-otp}"` |

## File Locations

| Purpose | Path |
|---------|------|
| Job definitions | `apps/background-jobs/src/jobs/*.ts` |
| Job factory | `apps/background-jobs/src/lib/jobs/createJob.ts` |
| Job registry | `apps/background-jobs/src/jobsList.ts` |
| BackgroundJobs service | `apps/background-jobs/src/exports/services/backgroundJobs.ts` |
| Test fixtures | `apps/background-jobs/src/testFixtures/backgroundJobs.ts` |
| Main layers | `apps/background-jobs/src/layers.ts` |
| Entry point | `apps/background-jobs/src/index.ts` |
