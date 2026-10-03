import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { GenericError, SlackImportStateError } from "@reintersect/effect/errors";
import { clampImportWindow } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Predicate } from "effect";
import { DbError } from "#errors/index";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";
import { loadImportForAdmin } from "./access";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "./jobOptions";

export const SLACK_PROPOSAL_MAX_REQUESTS = 3;

const dbFailure = (message: string) => () => new DbError({ message });

const schedulingFailure = () =>
  new GenericError({ message: "The Slack import could not be scheduled" });

export interface ConfirmSlackImportOptionsOptions {
  readonly importId: string;
  readonly windowDays: 30 | 90;
  readonly includeBookmarks: boolean;
  readonly includePins: boolean;
  readonly includeEmoji: boolean;
  readonly includeMemory: boolean;
}

export const confirmSlackImportOptions = Effect.fn("slackImport.confirmOptions")(function* ({
  importId,
  windowDays,
  includeBookmarks,
  includePins,
  includeEmoji,
  includeMemory,
}: ConfirmSlackImportOptionsOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { paid, slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "active") {
    return yield* new SlackImportStateError({ expected: "active" });
  }

  if (slackImport.optionsConfirmedAt !== null) return { importId };

  const connection = yield* db.slackImportPrivate
    .findUnique({ where: { importId }, select: { tokenEnvelope: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack connection")));
  const billable = yield* db.subscription
    .findFirst({
      where: { referenceId: paid.org.id, status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the workspace plan")));
  const wantsExtras =
    Predicate.isNotNullable(connection?.tokenEnvelope) &&
    (includeBookmarks || includePins || includeEmoji);

  yield* db.slackImport
    .update({
      where: { id: importId },
      data: {
        windowDays: clampImportWindow({ days: windowDays, paid: billable !== null }),
        includeBookmarks,
        includePins,
        includeEmoji,
        includeMemory,
        optionsConfirmedAt: new Date(yield* Clock.currentTimeMillis),
        wizardStep: "export",
        extrasStatus: wantsExtras ? "queued" : "skipped",
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to save the Slack import options")));

  yield* schedule("slack-import-extras", {
    payload: { importId },
    idempotencyKey: importId,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(schedulingFailure),
    Effect.when(() => wantsExtras),
  );

  const inspectedParts = yield* db.slackImportExportPart
    .findMany({ where: { importId, status: "inspected" }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack export parts")));

  yield* Effect.forEach(
    inspectedParts,
    ({ id }) =>
      schedule("slack-import-messages", {
        payload: { partId: id },
        idempotencyKey: id,
        attempts: SLACK_IMPORT_JOB_ATTEMPTS,
        backoff: SLACK_IMPORT_JOB_BACKOFF,
      }).pipe(Effect.mapError(schedulingFailure)),
    { discard: true },
  );

  return { importId };
});

export const cancelSlackImport = Effect.fn("slackImport.cancel")(function* (importId: string) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const schedule = yield* BackgroundJobs;

  const { slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status === "cancelled" || slackImport.status === "completed") {
    return { importId };
  }

  yield* db.slackImport
    .update({
      where: { id: importId },
      data: { status: "cancelled", activeOrganizationId: null },
    })
    .pipe(Effect.mapError(dbFailure("Failed to cancel the Slack import")));

  yield* schedule("slack-import-finalize", {
    payload: { importId, reason: "cancelled" },
    idempotencyKey: `${importId}-cancelled`,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(schedulingFailure));

  const parts = yield* db.slackImportExportPart
    .findMany({
      where: { importId, status: { not: "imported" }, objectDeletedAt: null },
      select: { id: true, objectKey: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack export parts")));

  yield* Effect.forEach(
    parts,
    ({ id, objectKey }) =>
      s3.deleteAgentAttachment(objectKey).pipe(
        Effect.andThen(Clock.currentTimeMillis),
        Effect.flatMap((now) =>
          db.slackImportExportPart.update({
            where: { id },
            data: { objectDeletedAt: new Date(now) },
          }),
        ),
        logAndIgnoreFailure({
          label: "Failed to delete a cancelled Slack export part",
          context: { importId, partId: id },
        }),
      ),
    { discard: true },
  );

  return { importId };
});

export const dismissSlackImport = Effect.fn("slackImport.dismiss")(function* (importId: string) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "completed" && slackImport.status !== "failed") {
    return yield* new SlackImportStateError({ expected: "completed" });
  }

  const releasesWorkspace = slackImport.status === "failed";

  yield* db.slackImport
    .update({
      where: { id: importId },
      data: {
        dismissedAt: new Date(yield* Clock.currentTimeMillis),
        ...(releasesWorkspace ? { activeOrganizationId: null } : {}),
      },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to dismiss the Slack import")),
      Effect.when(() => slackImport.dismissedAt === null),
    );

  yield* schedule("slack-import-finalize", {
    payload: { importId, reason: "cancelled" },
    idempotencyKey: `${importId}-cancelled`,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(schedulingFailure),
    Effect.when(() => releasesWorkspace),
  );

  return { importId };
});

export const retrySlackCircleProposal = Effect.fn("slackImport.retryCircleProposal")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "active" || slackImport.circlesConfirmedAt !== null) {
    return yield* new SlackImportStateError({ expected: "circles" });
  }

  const current = yield* db.slackImportPrivate
    .upsert({
      where: { importId },
      create: { importId },
      update: {},
      select: { proposalRequestCount: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack proposal state")));

  if (current.proposalRequestCount >= SLACK_PROPOSAL_MAX_REQUESTS) {
    return yield* new SlackImportStateError({ expected: "proposal retries remaining" });
  }

  const request = Math.max(current.proposalRequestCount, 1);

  const claimed = yield* db
    .$transaction(
      Effect.gen(function* () {
        const { count } = yield* db.slackImportPrivate.updateMany({
          where: { importId, proposalRequestCount: current.proposalRequestCount },
          data: { proposalRequestCount: request + 1 },
        });

        yield* db.slackImport
          .update({ where: { id: importId }, data: { proposalStatus: "queued" } })
          .pipe(Effect.when(() => count > 0));

        return count > 0;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record the Slack proposal retry")));

  if (!claimed) return yield* new SlackImportStateError({ expected: "proposal retries remaining" });

  yield* schedule("slack-import-propose-circles", {
    payload: { importId, request },
    idempotencyKey: `${importId}-${request}`,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(schedulingFailure));

  return { importId };
});
