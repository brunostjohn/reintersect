import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { AddJobError } from "@reintersect/background-jobs/errors";
import { CONNECTOR_IMPORT_JOB_OPTIONS } from "@reintersect/background-jobs/memory";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Exit, Layer, Option } from "effect";
import { scheduleConnectorImport } from "#connectorImportSync";

describe("scheduleConnectorImport", () => {
  it.effect(
    "queues the worker import job with the start idempotency key",
    Effect.fn(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* scheduleConnectorImport("import_1");

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "backfill-connector-memories",
          payload: { importId: "import_1" },
          idempotencyKey: "backfill-connector-memories-import_1-start",
          options: CONNECTOR_IMPORT_JOB_OPTIONS,
        },
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "logs and swallows a scheduling failure",
    Effect.fn(
      function* () {
        const result = yield* scheduleConnectorImport("import_1").pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(
        Layer.succeed(BackgroundJobs, (() =>
          Effect.fail(
            new AddJobError({
              jobId: "backfill-connector-memories",
              originalError: Option.none(),
            }),
          )) as never),
      ),
    ),
  );
});
