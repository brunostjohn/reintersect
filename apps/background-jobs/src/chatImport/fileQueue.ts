import type { Prisma } from "@reintersect/database";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Data, Duration, Effect, Match, Option, type Record } from "effect";
import { materializeLateFileRows } from "#chatImport/chat/late";
import {
  CHAT_IMPORT_FILE_ATTEMPT_BACKOFF,
  CHAT_IMPORT_FILE_MAX_ATTEMPTS,
  CHAT_IMPORT_FILE_MAX_BYTES,
  CHAT_IMPORT_MAX_TOTAL_BYTES,
  SLACK_FILE_PACE,
} from "#chatImport/constants";
import { SearchSyncScheduler } from "#services/searchSync";

export type ChatImportFileRow = Prisma.ChatImportFileModel;

export type ChatImportFileSkipReason = NonNullable<ChatImportFileRow["skipReason"]>;

export type ClaimedImportFile = Pick<
  ChatImportFileRow,
  "id" | "importId" | "sourceFileId" | "name" | "mimetype" | "sizeBytes" | "firstMessageId"
> & { readonly downloadUrl: string; readonly permalink: string | null };

export type FileTrickleStep = Data.TaggedEnum<{
  Advance: { readonly delayMs: number };
  Complete: Record.ReadonlyRecord<never, never>;
  Stop: Record.ReadonlyRecord<never, never>;
}>;

export const FileTrickleStep = Data.taggedEnum<FileTrickleStep>();

const PACE_MS = Duration.toMillis(SLACK_FILE_PACE);

const CLAIM_ORDER = [{ priority: "asc" }, { messageAt: "desc" }, { id: "asc" }] as const;

interface SettleFileOptions {
  readonly imported: ChatImportRow;
  readonly file: ChatImportFileRow;
  readonly status: "pending" | "skipped" | "failed";
  readonly skipReason?: ChatImportFileSkipReason;
  readonly attempts?: number;
  readonly nextAttemptAt?: Date;
  readonly lastErrorCode?: string;
}

export const settleFile = Effect.fn("chatImport.settleFile")(function* ({
  imported,
  file,
  status,
  skipReason,
  attempts,
  nextAttemptAt,
  lastErrorCode,
}: SettleFileOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.chatImportFile.update({
        where: { id: file.id },
        data: {
          status,
          skipReason: skipReason ?? null,
          attempts: attempts ?? file.attempts,
          nextAttemptAt: nextAttemptAt ?? null,
          lastErrorCode: lastErrorCode ?? file.lastErrorCode,
        },
      });
      yield* db.chatArchiveMessageFile
        .updateMany({
          where: { importId: file.importId, sourceFileId: file.sourceFileId },
          data: { status },
        })
        .pipe(Effect.when(() => status !== "pending"));
      yield* db.chatImport
        .update({
          where: { id: file.importId },
          data:
            status === "skipped"
              ? { filesSkipped: { increment: 1 } }
              : { filesFailed: { increment: 1 } },
        })
        .pipe(Effect.when(() => status !== "pending"));
    }),
  );

  yield* materializeLateFileRows({ chatImport: imported, sourceFileId: file.sourceFileId }).pipe(
    Effect.when(() => status !== "pending"),
  );
});

interface ChargeAttemptOptions {
  readonly imported: ChatImportRow;
  readonly file: ChatImportFileRow;
  readonly lastErrorCode: string;
}

export const chargeAttempt = Effect.fn("chatImport.chargeFileAttempt")(function* ({
  imported,
  file,
  lastErrorCode,
}: ChargeAttemptOptions) {
  const now = yield* Clock.currentTimeMillis;

  const attempts = file.attempts + 1;
  const backoff =
    CHAT_IMPORT_FILE_ATTEMPT_BACKOFF[attempts - 1] ?? CHAT_IMPORT_FILE_ATTEMPT_BACKOFF[2];

  yield* Effect.if(attempts >= CHAT_IMPORT_FILE_MAX_ATTEMPTS, {
    onTrue: () => settleFile({ imported, file, status: "failed", attempts, lastErrorCode }),
    onFalse: () =>
      settleFile({
        imported,
        file,
        status: "pending",
        attempts,
        lastErrorCode,
        nextAttemptAt: new Date(now + Duration.toMillis(backoff)),
      }),
  });
});

export const claimNextFile = Effect.fn("chatImport.claimNextFile")(function* (importId: string) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const candidate = yield* db.chatImportFile.findFirst({
    where: {
      importId,
      status: "pending",
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: [...CLAIM_ORDER],
  });

  if (candidate === null) return Option.none<ChatImportFileRow>();

  const claimed = yield* db.chatImportFile.updateMany({
    where: { id: candidate.id, status: "pending" },
    data: { status: "downloading" },
  });

  return Option.some(candidate).pipe(Option.filter(() => claimed.count > 0));
});

export const idleDelay = Effect.fn("chatImport.fileTrickleIdleDelay")(function* (importId: string) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const remaining = yield* db.chatImportFile.count({
    where: { importId, status: { in: ["pending", "downloading"] } },
  });

  if (remaining === 0) return Option.none<number>();

  const backedOff = yield* db.chatImportFile.findFirst({
    where: { importId, status: "pending", nextAttemptAt: { gt: new Date(now) } },
    orderBy: { nextAttemptAt: "asc" },
    select: { nextAttemptAt: true },
  });

  return Option.some(
    Option.match(Option.fromNullable(backedOff?.nextAttemptAt), {
      onNone: () => PACE_MS,
      onSome: (at) => Math.max(0, at.getTime() - now),
    }),
  );
});

interface ClaimNextFilesOptions {
  readonly importId: string;
  readonly limit: number;
  readonly where?: Prisma.ChatImportFileWhereInput;
}

export const claimNextFiles = Effect.fn("chatImport.claimNextFiles")(function* ({
  importId,
  limit,
  where = {},
}: ClaimNextFilesOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const candidates = yield* db.chatImportFile.findMany({
    where: {
      AND: [
        where,
        {
          importId,
          status: "pending",
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
        },
      ],
    },
    orderBy: [...CLAIM_ORDER],
    select: { id: true },
    take: limit,
  });

  if (!Array.isNonEmptyReadonlyArray(candidates)) return [];

  return yield* db.chatImportFile.updateManyAndReturn({
    where: { id: { in: Array.map(candidates, ({ id }) => id) }, status: "pending" },
    data: { status: "downloading" },
  });
});

export const fileSkipReason = (imported: ChatImportRow, file: ChatImportFileRow) =>
  Match.value(file).pipe(
    Match.when(
      ({ sizeBytes }) => sizeBytes > CHAT_IMPORT_FILE_MAX_BYTES,
      (): Option.Option<ChatImportFileSkipReason> => Option.some("tooLarge"),
    ),
    Match.when(
      ({ sizeBytes }) => imported.filesBytes + sizeBytes > CHAT_IMPORT_MAX_TOTAL_BYTES,
      (): Option.Option<ChatImportFileSkipReason> => Option.some("quotaExceeded"),
    ),
    Match.orElse(() => Option.none<ChatImportFileSkipReason>()),
  );

export const importUploaderMemberId = Effect.fn("chatImport.uploaderMemberId")(function* (
  imported: ChatImportRow,
) {
  const db = yield* PrismaService;

  if (imported.createdByMemberId !== null) return imported.createdByMemberId;

  const owner = yield* db.member.findFirstOrThrow({
    where: { organizationId: imported.organizationId, role: "owner", deactivated: false },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  return owner.id;
});

interface SyncCommittedFileOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly fileUploadId: string;
}

export const syncCommittedFile = Effect.fn("chatImport.scheduleFileSearchSync")(function* ({
  postIds,
  fileUploadId,
}: SyncCommittedFileOptions) {
  const searchSync = yield* SearchSyncScheduler;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return;

  yield* Effect.forEach(postIds, searchSync.schedulePostSync, { discard: true }).pipe(
    Effect.zipRight(searchSync.scheduleAssetSync(fileUploadId)),
    Effect.catchTags({
      AddJobError: (error) => Effect.logWarning("Could not schedule the search sync", error),
      GetQueueError: (error) => Effect.logWarning("Could not schedule the search sync", error),
    }),
  );
});
