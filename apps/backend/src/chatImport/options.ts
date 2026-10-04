import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError, GenericError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Predicate } from "effect";
import { scheduleDiscordLeave, startDiscordTracks } from "#chatImport/discord/bot";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "./jobOptions";
import { planImportWindow } from "./window";

export const CHAT_IMPORT_PROPOSAL_MAX_REQUESTS = 3;

const dbFailure = (message: string) => () => new DbError({ message });

const schedulingFailure = () => new GenericError({ message: "The import could not be scheduled" });

export interface ConfirmChatImportOptionsOptions {
  readonly importId: string;
  readonly windowDays: 30 | 90;
  readonly includeBookmarks: boolean;
  readonly includePins: boolean;
  readonly includeEmoji: boolean;
  readonly includeMemory: boolean;
}

export const confirmChatImportOptions = Effect.fn("chatImport.confirmOptions")(function* ({
  importId,
  windowDays,
  includeBookmarks,
  includePins,
  includeEmoji,
  includeMemory,
}: ConfirmChatImportOptionsOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (chatImport.optionsConfirmedAt !== null) return { importId };

  const connection = yield* db.chatImportPrivate
    .findUnique({ where: { importId }, select: { tokenEnvelope: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the import connection")));
  const plannedWindowDays = yield* planImportWindow({
    organizationId: paid.org.id,
    days: windowDays,
  });
  const discordImport = chatImport.provider === "discord";
  const slackExtras = chatImport.provider === "slack";
  const wantsExtras = discordImport
    ? includeEmoji
    : Predicate.isNotNullable(connection?.tokenEnvelope) &&
      ((slackExtras && (includeBookmarks || includePins)) || includeEmoji);

  yield* db.chatImport
    .update({
      where: { id: importId },
      data: {
        windowDays: plannedWindowDays,
        includeBookmarks: slackExtras && includeBookmarks,
        includePins: slackExtras && includePins,
        includeEmoji,
        includeMemory,
        optionsConfirmedAt: new Date(yield* Clock.currentTimeMillis),
        wizardStep: "export",
        extrasStatus: wantsExtras ? "queued" : "skipped",
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to save the import options")));

  yield* schedule("chat-import-extras", {
    payload: { importId },
    idempotencyKey: importId,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(schedulingFailure),
    Effect.when(() => wantsExtras),
  );

  yield* startDiscordTracks(chatImport).pipe(
    Effect.mapError(schedulingFailure),
    Effect.when(() => discordImport),
  );

  const inspectedParts = yield* db.chatImportExportPart
    .findMany({ where: { importId, status: "inspected" }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the export parts")));

  yield* Effect.forEach(
    inspectedParts,
    ({ id }) =>
      schedule("chat-import-messages", {
        payload: { partId: id },
        idempotencyKey: id,
        attempts: CHAT_IMPORT_JOB_ATTEMPTS,
        backoff: CHAT_IMPORT_JOB_BACKOFF,
      }).pipe(Effect.mapError(schedulingFailure)),
    { discard: true },
  );

  return { importId };
});

export const cancelChatImport = Effect.fn("chatImport.cancel")(function* (importId: string) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const schedule = yield* BackgroundJobs;

  const { chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status === "cancelled" || chatImport.status === "completed") {
    return { importId };
  }

  yield* db.chatImport
    .update({
      where: { id: importId },
      data: { status: "cancelled", activeOrganizationId: null },
    })
    .pipe(Effect.mapError(dbFailure("Failed to cancel the import")));

  yield* schedule("chat-import-finalize", {
    payload: { importId, reason: "cancelled" },
    idempotencyKey: `${importId}-cancelled`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(schedulingFailure));
  yield* scheduleDiscordLeave(chatImport).pipe(Effect.mapError(schedulingFailure));

  const parts = yield* db.chatImportExportPart
    .findMany({
      where: { importId, status: { not: "imported" }, objectDeletedAt: null },
      select: { id: true, objectKey: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the export parts")));

  yield* Effect.forEach(
    parts,
    ({ id, objectKey }) =>
      s3.deleteAgentAttachment(objectKey).pipe(
        Effect.andThen(Clock.currentTimeMillis),
        Effect.flatMap((now) =>
          db.chatImportExportPart.update({
            where: { id },
            data: { objectDeletedAt: new Date(now) },
          }),
        ),
        logAndIgnoreFailure({
          label: "Failed to delete a cancelled export part",
          context: { importId, partId: id },
        }),
      ),
    { discard: true },
  );

  return { importId };
});

export const dismissChatImport = Effect.fn("chatImport.dismiss")(function* (importId: string) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "completed" && chatImport.status !== "failed") {
    return yield* new ChatImportStateError({ expected: "completed" });
  }

  const releasesWorkspace = chatImport.status === "failed";

  yield* db.chatImport
    .update({
      where: { id: importId },
      data: {
        dismissedAt: new Date(yield* Clock.currentTimeMillis),
        ...(releasesWorkspace ? { activeOrganizationId: null } : {}),
      },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to dismiss the import")),
      Effect.when(() => chatImport.dismissedAt === null),
    );

  yield* schedule("chat-import-finalize", {
    payload: { importId, reason: "cancelled" },
    idempotencyKey: `${importId}-cancelled`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(
    Effect.mapError(schedulingFailure),
    Effect.when(() => releasesWorkspace),
  );
  yield* scheduleDiscordLeave(chatImport).pipe(Effect.mapError(schedulingFailure));

  return { importId };
});

export const retryChatImportCircleProposal = Effect.fn("chatImport.retryCircleProposal")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active" || chatImport.circlesConfirmedAt !== null) {
    return yield* new ChatImportStateError({ expected: "circles" });
  }

  const current = yield* db.chatImportPrivate
    .upsert({
      where: { importId },
      create: { importId },
      update: {},
      select: { proposalRequestCount: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the proposal state")));

  if (current.proposalRequestCount >= CHAT_IMPORT_PROPOSAL_MAX_REQUESTS) {
    return yield* new ChatImportStateError({ expected: "proposal retries remaining" });
  }

  const request = Math.max(current.proposalRequestCount, 1);

  const claimed = yield* db
    .$transaction(
      Effect.gen(function* () {
        const { count } = yield* db.chatImportPrivate.updateMany({
          where: { importId, proposalRequestCount: current.proposalRequestCount },
          data: { proposalRequestCount: request + 1 },
        });

        yield* db.chatImport
          .update({ where: { id: importId }, data: { proposalStatus: "queued" } })
          .pipe(Effect.when(() => count > 0));

        return count > 0;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record the proposal retry")));

  if (!claimed) return yield* new ChatImportStateError({ expected: "proposal retries remaining" });

  yield* schedule("chat-import-propose-circles", {
    payload: { importId, request },
    idempotencyKey: `${importId}-${request}`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(schedulingFailure));

  return { importId };
});
