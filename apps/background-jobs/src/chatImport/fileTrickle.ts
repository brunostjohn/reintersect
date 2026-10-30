import type {
  ChatImportFileRow,
  ChatImportFileSkipReason,
  ClaimedImportFile,
} from "#chatImport/fileQueue";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Match, Option, Random } from "effect";
import { materializeLateFileRows } from "#chatImport/chat/late";
import {
  SLACK_FILE_PACE,
  SLACK_FILE_PACE_JITTER,
  SLACK_RATE_LIMIT_MAX_WAIT,
} from "#chatImport/constants";
import { transferDiscordFiles } from "#chatImport/discord/files/transfer";
import { commitDownloadedFile } from "#chatImport/fileCommit";
import {
  chargeAttempt,
  claimNextFile,
  FileTrickleStep,
  fileSkipReason,
  idleDelay,
  importUploaderMemberId,
  settleFile,
  syncCommittedFile,
} from "#chatImport/fileQueue";
import { completeFileTrickle } from "#chatImport/finalize";
import { failImport, importToken, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { attachDirectMessageFile } from "#chatImport/slack/dmFiles";
import { downloadSlackFile } from "#chatImport/slack/fileDownload";

const PACE_MS = Duration.toMillis(SLACK_FILE_PACE);

const pacedDelay = Random.nextRange(1 - SLACK_FILE_PACE_JITTER, 1 + SLACK_FILE_PACE_JITTER).pipe(
  Effect.map((factor) => Math.round(PACE_MS * factor)),
);

export const startFileTrickle = Effect.fn("chatImport.startFileTrickle")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const source = yield* db.chatImport.findUnique({
    where: { id: importId },
    select: { provider: true, private: { select: { tokenEnvelope: true } } },
  });
  const downloadable = source?.provider === "discord" || Boolean(source?.private?.tokenEnvelope);

  if (!downloadable) {
    yield* transitionTrack({ importId, track: "files", from: ["idle", "queued"], to: "skipped" });
    return yield* scheduling.finalize({ importId, reason: "completed" });
  }

  yield* transitionTrack({ importId, track: "files", from: ["idle", "queued"], to: "running" });

  const active = yield* loadActiveImport(importId);
  const awaitingFirstRun = Option.exists(
    active,
    ({ filesStatus, filesNextRunAt }) => filesStatus === "running" && filesNextRunAt === null,
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.files.awaiting_first_run": awaitingFirstRun });
  yield* scheduling
    .files({ importId, seq: 0, delayMs: 0 })
    .pipe(Effect.when(() => awaitingFirstRun));
});

interface AdvanceOptions {
  readonly imported: ChatImportRow;
  readonly seq: number;
  readonly delayMs: number;
}

const advance = Effect.fn("chatImport.advanceFileTrickle")(function* ({
  imported,
  seq,
  delayMs,
}: AdvanceOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const now = yield* Clock.currentTimeMillis;
  const moved = yield* db.chatImport.updateMany({
    where: {
      id: imported.id,
      status: "active",
      filesStatus: "running",
      filesNextRunAt: imported.filesNextRunAt,
    },
    data: { filesNextRunAt: new Date(now + delayMs) },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.files.next_seq": seq + 1,
    "slack_import.files.delay_ms": delayMs,
    "slack_import.files.advanced": moved.count > 0,
  });

  if (moved.count === 0) return;

  yield* scheduling.files({ importId: imported.id, seq: seq + 1, delayMs });
});

interface TransferFileOptions {
  readonly imported: ChatImportRow;
  readonly file: ChatImportFileRow;
  readonly claimed: ClaimedImportFile;
}

const transferSlackFile = Effect.fn("chatImport.transferFile")(function* ({
  imported,
  file,
  claimed,
}: TransferFileOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const paused = Effect.gen(function* () {
    yield* settleFile({ imported, file, status: "pending" });
    yield* failImport({ importId, stage: "files", code: "authRevoked", track: "files" });

    return Option.none<number>();
  });
  const attemptFailed = (code: string) =>
    chargeAttempt({ imported, file, lastErrorCode: code }).pipe(
      Effect.zipRight(pacedDelay),
      Effect.map(Option.some),
    );
  const skipped = (skipReason: ChatImportFileSkipReason) =>
    settleFile({ imported, file, status: "skipped", skipReason }).pipe(Effect.as(Option.some(0)));

  return yield* Effect.gen(function* () {
    const token = yield* importToken(importId);
    const memberId = yield* importUploaderMemberId(imported);
    const { fileUploadId, sizeBytes } = yield* downloadSlackFile({
      file: claimed,
      token,
      organizationId: imported.organizationId,
      memberId,
    });
    const postIds = yield* commitDownloadedFile({ file: claimed, fileUploadId, sizeBytes });

    yield* materializeLateFileRows({ chatImport: imported, sourceFileId: claimed.sourceFileId });
    yield* attachDirectMessageFile({ file: claimed, fileUploadId, sizeBytes });
    yield* syncCommittedFile({ postIds, fileUploadId });

    return Option.some(yield* pacedDelay);
  }).pipe(
    Effect.catchTags({
      SlackRateLimitedError: ({ retryAfterMs }) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const waitMs = Math.min(
            Math.max(retryAfterMs, 1000),
            Duration.toMillis(SLACK_RATE_LIMIT_MAX_WAIT),
          );

          yield* settleFile({ imported, file, status: "pending" });
          yield* db.chatImport.update({
            where: { id: importId },
            data: { rateLimitedUntil: new Date(now + waitMs) },
          });

          return Option.some(waitMs);
        }),
      SlackTokenInvalidError: () => paused,
      ChatImportTokenMissingError: () => paused,
      SlackApiError: ({ cause }) =>
        Match.value(cause).pipe(
          Match.tag("SlackPlatformCause", ({ code }) =>
            Match.value(code).pipe(
              Match.when("file_not_found", () => skipped("notFound")),
              Match.when("forbidden", () => skipped("forbidden")),
              Match.orElse(() => attemptFailed(`slack_${code}`)),
            ),
          ),
          Match.orElse(() => attemptFailed("slack_unavailable")),
        ),
      S3Error: () => attemptFailed("storage_unavailable"),
      SlackFileDownloadTimeoutError: () => attemptFailed("timeout"),
      SystemError: () => attemptFailed("filesystem"),
      BadArgument: () => attemptFailed("filesystem"),
    }),
  );
});

const processSlackFile = Effect.fn("chatImport.processFile")(function* (
  imported: ChatImportRow,
  file: ChatImportFileRow,
) {
  yield* Effect.annotateCurrentSpan({ "slack_import.file.id": file.id });

  const skipReason = fileSkipReason(imported, file);
  const url = Option.fromNullable(file.downloadUrl);

  if (Option.isSome(skipReason) || Option.isNone(url)) {
    yield* settleFile({
      imported,
      file,
      status: "skipped",
      skipReason: Option.getOrElse(skipReason, (): ChatImportFileSkipReason => "notFound"),
    });
    return Option.some(0);
  }

  return yield* transferSlackFile({
    imported,
    file,
    claimed: { ...file, downloadUrl: url.value },
  });
});

const trickleSlackFile = Effect.fn("chatImport.trickleSlackFile")(function* (
  imported: ChatImportRow,
) {
  const claimed = yield* claimNextFile(imported.id);

  if (Option.isNone(claimed)) {
    return Option.match(yield* idleDelay(imported.id), {
      onNone: () => FileTrickleStep.Complete(),
      onSome: (delayMs) => FileTrickleStep.Advance({ delayMs }),
    });
  }

  return Option.match(yield* processSlackFile(imported, claimed.value), {
    onNone: () => FileTrickleStep.Stop(),
    onSome: (delayMs) => FileTrickleStep.Advance({ delayMs }),
  });
});

interface RunFileTrickleOptions {
  readonly importId: string;
  readonly seq: number;
}

export const runFileTrickle = Effect.fn("chatImport.runFileTrickle")(function* ({
  importId,
  seq,
}: RunFileTrickleOptions) {
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active) || active.value.filesStatus !== "running") return;

  const imported = active.value;
  const now = yield* Clock.currentTimeMillis;
  const rateLimitedMs = (imported.rateLimitedUntil?.getTime() ?? 0) - now;

  if (rateLimitedMs > 0) return yield* advance({ imported, seq, delayMs: rateLimitedMs });

  const step = yield* Match.value(imported.provider).pipe(
    Match.when("slack", () => trickleSlackFile(imported)),
    Match.when("discord", () => transferDiscordFiles(imported)),
    Match.exhaustive,
  );

  yield* FileTrickleStep.$match(step, {
    Advance: ({ delayMs }) => advance({ imported, seq, delayMs }),
    Complete: () => completeFileTrickle(importId),
    Stop: () => Effect.void,
  });
});
