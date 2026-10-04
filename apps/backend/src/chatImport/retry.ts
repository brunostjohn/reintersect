import type { Prisma } from "@reintersect/database";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError, GenericError } from "@reintersect/effect/errors";
import { Array, Clock, Effect, Match, Option } from "effect";
import { isDiscordBotImport } from "#chatImport/discord/bot";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "./jobOptions";
import { CHAT_IMPORT_PROPOSAL_MAX_REQUESTS } from "./options";

const RECONNECT_FAILURE_CODES = [
  "authRevoked",
  "scopeMissing",
  "missingPermissions",
  "botRemoved",
] as const;

const dbFailure = (message: string) => () => new DbError({ message });

const schedulingFailure = () => new GenericError({ message: "The import could not be scheduled" });

interface RetryPlanOptions {
  readonly chatImport: Prisma.ChatImportModel;
  readonly now: number;
}

const claimProposalRequest = Effect.fn("chatImport.claimProposalRetry")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const current = yield* db.chatImportPrivate
    .upsert({
      where: { importId },
      create: { importId },
      update: {},
      select: { proposalRequestCount: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the proposal state")));

  if (current.proposalRequestCount >= CHAT_IMPORT_PROPOSAL_MAX_REQUESTS) {
    return yield* new ChatImportStateError({ expected: "proposal retries left" });
  }

  const request = Math.max(current.proposalRequestCount, 1);
  const { count } = yield* db.chatImportPrivate
    .updateMany({
      where: { importId, proposalRequestCount: current.proposalRequestCount },
      data: { proposalRequestCount: request + 1 },
    })
    .pipe(Effect.mapError(dbFailure("Failed to record the proposal retry")));

  if (count === 0) return yield* new ChatImportStateError({ expected: "proposal retries left" });

  return request;
});

const planRetry = Effect.fn("chatImport.planRetry")(function* ({
  chatImport,
  now,
}: RetryPlanOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const importId = chatImport.id;
  const retryKey = `${importId}-retry-${now}`;
  const snapshotRequest = {
    payload: { importId },
    idempotencyKey: retryKey,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  };

  return yield* Match.value(chatImport.failedStage).pipe(
    Match.whenOr("oauth", "snapshot", () =>
      Effect.succeed({
        data: { snapshotStatus: "queued" as const },
        followUp: Effect.if(chatImport.provider === "discord", {
          onTrue: () => schedule("chat-import-discord-snapshot", snapshotRequest),
          onFalse: () => schedule("chat-import-snapshot", snapshotRequest),
        }),
      }),
    ),
    Match.when("proposal", () =>
      claimProposalRequest(importId).pipe(
        Effect.map((request) => ({
          data: { proposalStatus: "queued" as const },
          followUp: schedule("chat-import-propose-circles", {
            payload: { importId, request },
            idempotencyKey: `${importId}-${request}`,
            attempts: CHAT_IMPORT_JOB_ATTEMPTS,
            backoff: CHAT_IMPORT_JOB_BACKOFF,
          }),
        })),
      ),
    ),
    Match.when("extras", () =>
      Effect.succeed({
        data: { extrasStatus: "queued" as const },
        followUp: schedule("chat-import-extras", {
          payload: { importId },
          idempotencyKey: retryKey,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("circles", () =>
      Effect.succeed({
        data: { circlesStatus: "queued" as const },
        followUp: schedule("chat-import-create-circles", {
          payload: { importId },
          idempotencyKey: `${importId}-circles-retry-${now}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("export", () =>
      Effect.if(chatImport.messagesStatus === "failed", {
        onTrue: () =>
          db.chatImportExportPart.count({ where: { importId, status: "imported" } }).pipe(
            Effect.mapError(dbFailure("Failed to count the imported export parts")),
            Effect.map((imported) => ({
              messagesStatus: imported > 0 ? ("running" as const) : ("idle" as const),
            })),
          ),
        onFalse: () => Effect.succeed({}),
      }).pipe(Effect.map((data) => ({ data, followUp: Effect.void }))),
    ),
    Match.when(
      (stage) => stage === "messages" && isDiscordBotImport(chatImport),
      () =>
        Effect.succeed({
          data: { messagesStatus: "running" as const },
          followUp: schedule("chat-import-discord-history", {
            payload: { importId, restartKey: `retry-${now}` },
            idempotencyKey: `${importId}-history-retry-${now}`,
            attempts: CHAT_IMPORT_JOB_ATTEMPTS,
            backoff: CHAT_IMPORT_JOB_BACKOFF,
          }),
        }),
    ),
    Match.when("messages", () =>
      db.chatImportExportPart
        .findMany({
          where: { importId, status: { in: ["inspected", "importing"] } },
          select: { id: true },
        })
        .pipe(
          Effect.mapError(dbFailure("Failed to load the export parts")),
          Effect.map((parts) => ({
            data: { messagesStatus: "queued" as const },
            followUp: Effect.forEach(
              parts,
              ({ id }) =>
                schedule("chat-import-messages", {
                  payload: { partId: id },
                  idempotencyKey: `${id}-retry-${now}`,
                  attempts: CHAT_IMPORT_JOB_ATTEMPTS,
                  backoff: CHAT_IMPORT_JOB_BACKOFF,
                }),
              { discard: true },
            ),
          })),
        ),
    ),
    Match.when("files", () =>
      Effect.succeed({
        data: { filesStatus: "running" as const, filesNextRunAt: new Date(now) },
        followUp: schedule("chat-import-files", {
          payload: { importId, seq: now },
          idempotencyKey: `${importId}-${now}`,
          delay: 0,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.when("finalize", () =>
      Effect.succeed({
        data: {},
        followUp: schedule("chat-import-finalize", {
          payload: { importId, reason: "completed" },
          idempotencyKey: `${importId}-completed-retry-${now}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        }),
      }),
    ),
    Match.orElse(() => Effect.fail(new ChatImportStateError({ expected: "reconnect" }))),
  );
});

export const needsChatImportReconnect = ({ failedStage, failureCode }: Prisma.ChatImportModel) =>
  failedStage === "oauth" ||
  Option.fromNullable(failureCode).pipe(
    Option.exists((code) => Array.contains(RECONNECT_FAILURE_CODES, code)),
  );

export const reactivateChatImport = Effect.fn("chatImport.reactivate")(function* (
  chatImport: Prisma.ChatImportModel,
) {
  const db = yield* PrismaService;

  const importId = chatImport.id;
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.failed_stage": chatImport.failedStage ?? "none",
  });

  const { followUp } = yield* db.$transaction(
    Effect.gen(function* () {
      const holder = yield* db.chatImport
        .findUnique({
          where: { activeOrganizationId: chatImport.organizationId },
          select: { id: true },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.mapError(dbFailure("Failed to load the active import")),
        );

      if (Option.exists(holder, ({ id }) => id !== importId)) {
        return yield* new ChatImportStateError({ expected: "no other active import" });
      }

      const plan = yield* planRetry({ chatImport, now });

      const { count } = yield* db.chatImport
        .updateMany({
          where: { id: importId, status: "failed" },
          data: {
            ...plan.data,
            status: "active",
            activeOrganizationId: chatImport.organizationId,
            failedStage: null,
            failureCode: null,
          },
        })
        .pipe(
          Effect.mapError((error) =>
            Match.value(error).pipe(
              Match.tag(
                "PrismaUniqueConstraintError",
                () => new ChatImportStateError({ expected: "no other active import" }),
              ),
              Match.orElse(() => new DbError({ message: "Failed to reactivate the import" })),
            ),
          ),
        );

      if (count === 0) return yield* new ChatImportStateError({ expected: "failed" });

      return plan;
    }),
  );

  yield* Effect.mapError(followUp, schedulingFailure);

  return { importId };
});

export const retryChatImport = Effect.fn("chatImport.retry")(function* (importId: string) {
  const { chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "failed") {
    return yield* new ChatImportStateError({ expected: "failed" });
  }

  if (needsChatImportReconnect(chatImport)) {
    return yield* new ChatImportStateError({ expected: "reconnect" });
  }

  return yield* reactivateChatImport(chatImport);
});
