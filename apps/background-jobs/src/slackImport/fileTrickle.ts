import type { SlackFileSkipReason, SlackImportFileRow } from "#slackImport/fileQueue";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Match, Option, Random } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  SLACK_FILE_MAX_BYTES,
  SLACK_FILE_PACE,
  SLACK_FILE_PACE_JITTER,
  SLACK_IMPORT_MAX_TOTAL_BYTES,
  SLACK_RATE_LIMIT_MAX_WAIT,
} from "#slackImport/constants";
import { commitDownloadedFile } from "#slackImport/fileCommit";
import { type ClaimedSlackFile, downloadSlackFile } from "#slackImport/fileDownload";
import { chargeAttempt, claimNextFile, idleDelay, settleFile } from "#slackImport/fileQueue";
import { completeFileTrickle } from "#slackImport/finalize";
import { failImport, importToken, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

const PACE_MS = Duration.toMillis(SLACK_FILE_PACE);

const pacedDelay = Random.nextRange(1 - SLACK_FILE_PACE_JITTER, 1 + SLACK_FILE_PACE_JITTER).pipe(
  Effect.map((factor) => Math.round(PACE_MS * factor)),
);

export const startFileTrickle = Effect.fn("slackImport.startFileTrickle")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const secrets = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { tokenEnvelope: true },
  });

  if (!secrets?.tokenEnvelope) {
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
  readonly imported: SlackImportRow;
  readonly seq: number;
  readonly delayMs: number;
}

const advance = Effect.fn("slackImport.advanceFileTrickle")(function* ({
  imported,
  seq,
  delayMs,
}: AdvanceOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const now = yield* Clock.currentTimeMillis;
  const moved = yield* db.slackImport.updateMany({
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

const uploaderMemberId = Effect.fn("slackImport.uploaderMemberId")(function* (
  imported: SlackImportRow,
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

const scheduleSearchSync = Effect.fn("slackImport.scheduleFileSearchSync")(function* (
  postIds: ReadonlyArray<string>,
  fileUploadId: string,
) {
  const searchSync = yield* SearchSyncScheduler;

  yield* Effect.forEach(postIds, searchSync.schedulePostSync, { discard: true });
  yield* searchSync.scheduleAssetSync(fileUploadId);
});

const guardSkipReason = (imported: SlackImportRow, file: SlackImportFileRow) =>
  Match.value(file).pipe(
    Match.when(
      ({ sizeBytes }) => sizeBytes > SLACK_FILE_MAX_BYTES,
      (): Option.Option<SlackFileSkipReason> => Option.some("tooLarge"),
    ),
    Match.when(
      ({ sizeBytes }) => imported.filesBytes + sizeBytes > SLACK_IMPORT_MAX_TOTAL_BYTES,
      (): Option.Option<SlackFileSkipReason> => Option.some("quotaExceeded"),
    ),
    Match.orElse(() => Option.none<SlackFileSkipReason>()),
  );

interface TransferFileOptions {
  readonly imported: SlackImportRow;
  readonly file: SlackImportFileRow;
  readonly claimed: ClaimedSlackFile;
}

const transferFile = Effect.fn("slackImport.transferFile")(function* ({
  imported,
  file,
  claimed,
}: TransferFileOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const paused = Effect.gen(function* () {
    yield* settleFile({ file, status: "pending" });
    yield* failImport({ importId, stage: "files", code: "slackAuthRevoked", track: "files" });

    return Option.none<number>();
  });
  const attemptFailed = (code: string) =>
    chargeAttempt(file, code).pipe(Effect.zipRight(pacedDelay), Effect.map(Option.some));
  const skipped = (skipReason: SlackFileSkipReason) =>
    settleFile({ file, status: "skipped", skipReason }).pipe(Effect.as(Option.some(0)));

  return yield* Effect.gen(function* () {
    const token = yield* importToken(importId);
    const memberId = yield* uploaderMemberId(imported);
    const { fileUploadId, sizeBytes } = yield* downloadSlackFile({
      file: claimed,
      token,
      organizationId: imported.organizationId,
      memberId,
    });
    const patchedPostIds = yield* commitDownloadedFile({ file: claimed, fileUploadId, sizeBytes });

    yield* scheduleSearchSync(patchedPostIds, fileUploadId).pipe(
      Effect.catchTags({
        AddJobError: (error) => Effect.logWarning("Could not schedule the search sync", error),
        GetQueueError: (error) => Effect.logWarning("Could not schedule the search sync", error),
      }),
      Effect.when(() => Array.isNonEmptyReadonlyArray(patchedPostIds)),
    );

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

          yield* settleFile({ file, status: "pending" });
          yield* db.slackImport.update({
            where: { id: importId },
            data: { rateLimitedUntil: new Date(now + waitMs) },
          });

          return Option.some(waitMs);
        }),
      SlackTokenInvalidError: () => paused,
      SlackImportTokenMissingError: () => paused,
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

const processFile = Effect.fn("slackImport.processFile")(function* (
  imported: SlackImportRow,
  file: SlackImportFileRow,
) {
  yield* Effect.annotateCurrentSpan({ "slack_import.file.id": file.id });

  const skipReason = guardSkipReason(imported, file);
  const url = Option.fromNullable(file.urlPrivateDownload);

  if (Option.isSome(skipReason) || Option.isNone(url)) {
    yield* settleFile({
      file,
      status: "skipped",
      skipReason: Option.getOrElse(skipReason, (): SlackFileSkipReason => "notFound"),
    });
    return Option.some(0);
  }

  return yield* transferFile({
    imported,
    file,
    claimed: { ...file, urlPrivateDownload: url.value },
  });
});

interface RunFileTrickleOptions {
  readonly importId: string;
  readonly seq: number;
}

export const runFileTrickle = Effect.fn("slackImport.runFileTrickle")(function* ({
  importId,
  seq,
}: RunFileTrickleOptions) {
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active) || active.value.filesStatus !== "running") return;

  const imported = active.value;
  const now = yield* Clock.currentTimeMillis;
  const rateLimitedMs = (imported.rateLimitedUntil?.getTime() ?? 0) - now;

  if (rateLimitedMs > 0) return yield* advance({ imported, seq, delayMs: rateLimitedMs });

  const claimed = yield* claimNextFile(importId);
  const delayMs = yield* Option.match(claimed, {
    onNone: () => idleDelay(importId),
    onSome: (file) => processFile(imported, file),
  });

  if (Option.isSome(delayMs)) return yield* advance({ imported, seq, delayMs: delayMs.value });

  yield* completeFileTrickle(importId).pipe(Effect.when(() => Option.isNone(claimed)));
});
