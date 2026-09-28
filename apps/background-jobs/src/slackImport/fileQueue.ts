import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option } from "effect";
import {
  SLACK_FILE_ATTEMPT_BACKOFF,
  SLACK_FILE_MAX_ATTEMPTS,
  SLACK_FILE_PACE,
} from "#slackImport/constants";

export type SlackImportFileRow = Prisma.SlackImportFileModel;

export type SlackFileSkipReason = NonNullable<SlackImportFileRow["skipReason"]>;

const PACE_MS = Duration.toMillis(SLACK_FILE_PACE);

interface SettleFileOptions {
  readonly file: SlackImportFileRow;
  readonly status: "pending" | "skipped" | "failed";
  readonly skipReason?: SlackFileSkipReason;
  readonly attempts?: number;
  readonly nextAttemptAt?: Date;
  readonly lastErrorCode?: string;
}

export const settleFile = Effect.fn("slackImport.settleFile")(function* ({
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
      yield* db.slackImportFile.update({
        where: { id: file.id },
        data: {
          status,
          skipReason: skipReason ?? null,
          attempts: attempts ?? file.attempts,
          nextAttemptAt: nextAttemptAt ?? null,
          lastErrorCode: lastErrorCode ?? file.lastErrorCode,
        },
      });
      yield* db.slackArchiveMessageFile
        .updateMany({
          where: { importId: file.importId, slackFileId: file.slackFileId },
          data: { status },
        })
        .pipe(Effect.when(() => status !== "pending"));
      yield* db.slackImport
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
});

export const chargeAttempt = Effect.fn("slackImport.chargeFileAttempt")(function* (
  file: SlackImportFileRow,
  lastErrorCode: string,
) {
  const now = yield* Clock.currentTimeMillis;

  const attempts = file.attempts + 1;
  const backoff = SLACK_FILE_ATTEMPT_BACKOFF[attempts - 1] ?? SLACK_FILE_ATTEMPT_BACKOFF[2];

  yield* Effect.if(attempts >= SLACK_FILE_MAX_ATTEMPTS, {
    onTrue: () => settleFile({ file, status: "failed", attempts, lastErrorCode }),
    onFalse: () =>
      settleFile({
        file,
        status: "pending",
        attempts,
        lastErrorCode,
        nextAttemptAt: new Date(now + Duration.toMillis(backoff)),
      }),
  });
});

export const claimNextFile = Effect.fn("slackImport.claimNextFile")(function* (importId: string) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const candidate = yield* db.slackImportFile.findFirst({
    where: {
      importId,
      status: "pending",
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: [{ priority: "asc" }, { messageAt: "desc" }, { id: "asc" }],
  });

  if (candidate === null) return Option.none<SlackImportFileRow>();

  const claimed = yield* db.slackImportFile.updateMany({
    where: { id: candidate.id, status: "pending" },
    data: { status: "downloading" },
  });

  return Option.some(candidate).pipe(Option.filter(() => claimed.count > 0));
});

export const idleDelay = Effect.fn("slackImport.fileTrickleIdleDelay")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const remaining = yield* db.slackImportFile.count({
    where: { importId, status: { in: ["pending", "downloading"] } },
  });

  if (remaining === 0) return Option.none<number>();

  const backedOff = yield* db.slackImportFile.findFirst({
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
