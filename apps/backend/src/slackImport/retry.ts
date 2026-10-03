import type { Prisma } from "@reintersect/database";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { GenericError, SlackImportStateError } from "@reintersect/effect/errors";
import { Array, Clock, Effect, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "./jobOptions";
import { SLACK_PROPOSAL_MAX_REQUESTS } from "./options";

const RECONNECT_FAILURE_CODES = ["slackAuthRevoked", "slackScopeMissing"] as const;

const dbFailure = (message: string) => () => new DbError({ message });

const schedulingFailure = () =>
  new GenericError({ message: "The Slack import could not be scheduled" });

interface RetryPlanOptions {
  readonly slackImport: Prisma.SlackImportModel;
  readonly now: number;
}

const claimProposalRequest = Effect.fn("slackImport.claimProposalRetry")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const current = yield* db.slackImportPrivate
    .upsert({
      where: { importId },
      create: { importId },
      update: {},
      select: { proposalRequestCount: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack proposal state")));

  if (current.proposalRequestCount >= SLACK_PROPOSAL_MAX_REQUESTS) {
    return yield* new SlackImportStateError({ expected: "proposal retries left" });
  }

  const request = Math.max(current.proposalRequestCount, 1);
  const { count } = yield* db.slackImportPrivate
    .updateMany({
      where: { importId, proposalRequestCount: current.proposalRequestCount },
      data: { proposalRequestCount: request + 1 },
    })
    .pipe(Effect.mapError(dbFailure("Failed to record the Slack proposal retry")));

  if (count === 0) return yield* new SlackImportStateError({ expected: "proposal retries left" });

  return request;
});

const planRetry = Effect.fn("slackImport.planRetry")(function* ({
  slackImport,
  now,
}: RetryPlanOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const importId = slackImport.id;
  const retryKey = `${importId}-retry-${now}`;

  return yield* Match.value(slackImport.failedStage).pipe(
    Match.when("snapshot", () =>
      Effect.succeed({
        data: { snapshotStatus: "queued" as const },
        followUp: schedule("slack-import-snapshot", {
          payload: { importId },
          idempotencyKey: retryKey,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("proposal", () =>
      claimProposalRequest(importId).pipe(
        Effect.map((request) => ({
          data: { proposalStatus: "queued" as const },
          followUp: schedule("slack-import-propose-circles", {
            payload: { importId, request },
            idempotencyKey: `${importId}-${request}`,
            attempts: SLACK_IMPORT_JOB_ATTEMPTS,
            backoff: SLACK_IMPORT_JOB_BACKOFF,
          }),
        })),
      ),
    ),
    Match.when("extras", () =>
      Effect.succeed({
        data: { extrasStatus: "queued" as const },
        followUp: schedule("slack-import-extras", {
          payload: { importId },
          idempotencyKey: retryKey,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("circles", () =>
      Effect.succeed({
        data: { circlesStatus: "queued" as const },
        followUp: schedule("slack-import-create-circles", {
          payload: { importId },
          idempotencyKey: `${importId}-circles-retry-${now}`,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("export", () =>
      Effect.if(slackImport.messagesStatus === "failed", {
        onTrue: () =>
          db.slackImportExportPart.count({ where: { importId, status: "imported" } }).pipe(
            Effect.mapError(dbFailure("Failed to count the imported Slack export parts")),
            Effect.map((imported) => ({
              messagesStatus: imported > 0 ? ("running" as const) : ("idle" as const),
            })),
          ),
        onFalse: () => Effect.succeed({}),
      }).pipe(Effect.map((data) => ({ data, followUp: Effect.void }))),
    ),
    Match.when("messages", () =>
      db.slackImportExportPart
        .findMany({
          where: { importId, status: { in: ["inspected", "importing"] } },
          select: { id: true },
        })
        .pipe(
          Effect.mapError(dbFailure("Failed to load the Slack export parts")),
          Effect.map((parts) => ({
            data: { messagesStatus: "queued" as const },
            followUp: Effect.forEach(
              parts,
              ({ id }) =>
                schedule("slack-import-messages", {
                  payload: { partId: id },
                  idempotencyKey: `${id}-retry-${now}`,
                  attempts: SLACK_IMPORT_JOB_ATTEMPTS,
                  backoff: SLACK_IMPORT_JOB_BACKOFF,
                }),
              { discard: true },
            ),
          })),
        ),
    ),
    Match.when("files", () =>
      Effect.succeed({
        data: { filesStatus: "running" as const, filesNextRunAt: new Date(now) },
        followUp: schedule("slack-import-files", {
          payload: { importId, seq: now },
          idempotencyKey: `${importId}-${now}`,
          delay: 0,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("finalize", () =>
      Effect.succeed({
        data: {},
        followUp: schedule("slack-import-finalize", {
          payload: { importId, reason: "completed" },
          idempotencyKey: `${importId}-completed-retry-${now}`,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.orElse(() => Effect.fail(new SlackImportStateError({ expected: "reconnect" }))),
  );
});

export const retrySlackImport = Effect.fn("slackImport.retry")(function* (importId: string) {
  const db = yield* PrismaService;

  const { slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "failed") {
    return yield* new SlackImportStateError({ expected: "failed" });
  }

  const needsReconnect =
    slackImport.failedStage === "oauth" ||
    Option.fromNullable(slackImport.failureCode).pipe(
      Option.exists((code) => Array.contains(RECONNECT_FAILURE_CODES, code)),
    );

  if (needsReconnect) return yield* new SlackImportStateError({ expected: "reconnect" });

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.failed_stage": slackImport.failedStage ?? "none",
  });

  const { followUp } = yield* db.$transaction(
    Effect.gen(function* () {
      const holder = yield* db.slackImport
        .findUnique({
          where: { activeOrganizationId: slackImport.organizationId },
          select: { id: true },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.mapError(dbFailure("Failed to load the active Slack import")),
        );

      if (Option.exists(holder, ({ id }) => id !== importId)) {
        return yield* new SlackImportStateError({ expected: "no other active import" });
      }

      const plan = yield* planRetry({ slackImport, now });

      const { count } = yield* db.slackImport
        .updateMany({
          where: { id: importId, status: "failed" },
          data: {
            ...plan.data,
            status: "active",
            activeOrganizationId: slackImport.organizationId,
            failedStage: null,
            failureCode: null,
          },
        })
        .pipe(
          Effect.mapError((error) =>
            Match.value(error).pipe(
              Match.tag(
                "PrismaUniqueConstraintError",
                () => new SlackImportStateError({ expected: "no other active import" }),
              ),
              Match.orElse(() => new DbError({ message: "Failed to reactivate the Slack import" })),
            ),
          ),
        );

      if (count === 0) return yield* new SlackImportStateError({ expected: "failed" });

      return plan;
    }),
  );

  yield* Effect.mapError(followUp, schedulingFailure);

  return { importId };
});
