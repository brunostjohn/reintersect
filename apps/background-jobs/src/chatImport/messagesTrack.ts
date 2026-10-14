import type {
  ChatImportFailureCode,
  ChatImportRow,
  ChatImportTrackStatus,
} from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option, Predicate } from "effect";
import { reconcileImportTotals } from "#chatImport/archiveTotals";
import { uncrawledChannelCount } from "#chatImport/discord/crawl/progress";
import { isDiscordBotImport } from "#chatImport/discord/lifecycle/bot";
import { leaveDiscordGuildOnceHistorySettled } from "#chatImport/discord/lifecycle/settled";
import { markPartFailed } from "#chatImport/exportArchive";
import { scheduleMessagesFollowUps } from "#chatImport/messageFollowUps";
import {
  failImport,
  importAnalyticsSession,
  loadActiveImport,
  transitionTrack,
} from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

const PENDING_PART_STATUSES = [
  "reserved",
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
] as const;

const TRACK_UNSETTLED: ReadonlyArray<ChatImportTrackStatus> = ["queued", "running"];

const CIRCLES_READY: ReadonlyArray<ChatImportTrackStatus> = ["idle", "completed"];

const isConfirmed = ({ circlesConfirmedAt, optionsConfirmedAt }: ChatImportRow) =>
  circlesConfirmedAt !== null && optionsConfirmedAt !== null;

export const isReadyForMessages = (row: ChatImportRow) =>
  isConfirmed(row) && Array.contains(CIRCLES_READY, row.circlesStatus);

const isAwaitingCircles = (row: ChatImportRow) =>
  isConfirmed(row) && Array.contains(TRACK_UNSETTLED, row.circlesStatus);

export const messagesGate = (row: ChatImportRow) =>
  Match.value(row).pipe(
    Match.when(isAwaitingCircles, () => "waitForCircles" as const),
    Match.when(Predicate.not(isReadyForMessages), () => "stop" as const),
    Match.when(
      ({ extrasStatus }) => Array.contains(TRACK_UNSETTLED, extrasStatus),
      () => "waitForExtras" as const,
    ),
    Match.orElse(() => "proceed" as const),
  );

const owesFollowUps = ({ messagesStatus, followUpsScheduledAt }: ChatImportRow) =>
  Array.contains(TRACK_UNSETTLED, messagesStatus) ||
  (messagesStatus === "completed" && followUpsScheduledAt === null);

export const beginMessagesTrack = Effect.fn("chatImport.beginMessagesTrack")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const started = yield* transitionTrack({
    importId,
    track: "messages",
    from: ["idle", "queued"],
    to: "running",
  });

  yield* db.chatImport.updateMany({
    where: { id: importId, messagesStartedAt: null },
    data: { messagesStartedAt: new Date(now) },
  });

  return started;
});

const completeMessagesTrack = Effect.fn("chatImport.completeMessagesTrack")(function* (
  importId: string,
) {
  const scheduling = yield* ChatImportScheduling;

  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;
  if (!owesFollowUps(active.value)) {
    return yield* scheduling
      .finalize({ importId, reason: "completed", restartKey: "archive-messages" })
      .pipe(Effect.when(() => active.value.messagesStatus === "completed"));
  }

  const row = active.value;
  const totals = yield* reconcileImportTotals(importId);
  const { circles } = yield* scheduleMessagesFollowUps({ importId, provider: row.provider });
  const completed = yield* transitionTrack({
    importId,
    track: "messages",
    from: ["queued", "running"],
    to: "completed",
  });

  yield* scheduling.finalize({ importId, reason: "completed", restartKey: "archive-messages" });

  if (!completed) return;

  const now = yield* Clock.currentTimeMillis;
  const session = yield* importAnalyticsSession(row);

  yield* Option.match(Option.all([session, totals]), {
    onNone: () => Effect.void,
    onSome: ([analytics, { messages, threads }]) =>
      analytics.capture("import_messages_completed", {
        history_mode: row.historyMode,
        import_id: importId,
        provider: row.provider,
        circles,
        messages,
        threads,
        window_days: row.windowDays,
        channels_failed: row.historyChannelsFailed,
        duration_ms: Math.max(0, now - (row.messagesStartedAt?.getTime() ?? now)),
        $insert_id: `chat-import-messages-completed-${importId}`,
      }),
  });
  yield* leaveDiscordGuildOnceHistorySettled(importId);
});

const sharedFailureCode = (codes: ReadonlyArray<ChatImportFailureCode | null>) =>
  Array.match(Array.dedupe(codes), {
    onEmpty: (): ChatImportFailureCode => "exportInvalid",
    onNonEmpty: ([code, ...others]): ChatImportFailureCode =>
      Array.isEmptyArray(others) && code !== null ? code : "exportInvalid",
  });

const completeExportMessagesIfDone = Effect.fn("chatImport.completeExportMessagesIfDone")(
  function* (importId: string) {
    const db = yield* PrismaService;

    const pending = yield* db.chatImportExportPart.count({
      where: { importId, status: { in: [...PENDING_PART_STATUSES] } },
    });
    const imported = yield* db.chatImportExportPart.count({
      where: { importId, status: "imported" },
    });

    if (pending > 0) return;

    if (imported === 0) {
      const failed = yield* db.chatImportExportPart.findMany({
        where: { importId, status: "failed" },
        select: { failureCode: true },
      });

      yield* failImport({
        importId,
        stage: "export",
        code: sharedFailureCode(Array.map(failed, ({ failureCode }) => failureCode)),
        track: "messages",
      }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(failed)));
      return;
    }

    yield* completeMessagesTrack(importId);
  },
);

export const completeMessagesIfDone = Effect.fn("chatImport.completeMessagesIfDone")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const row = Option.fromNullable(
    yield* db.chatImport.findUnique({
      where: { id: importId },
      select: { provider: true, source: true, messagesStatus: true },
    }),
  );

  if (Option.isNone(row) || !isDiscordBotImport(row.value)) {
    return yield* completeExportMessagesIfDone(importId);
  }

  if (row.value.messagesStatus !== "running") return;

  const uncrawled = yield* uncrawledChannelCount(importId);

  yield* completeMessagesTrack(importId).pipe(Effect.when(() => uncrawled === 0));
});

interface FailExportPartOptions {
  readonly partId: string;
  readonly code: ChatImportFailureCode;
}

export const failExportPart = Effect.fn("chatImport.failExportPart")(function* ({
  partId,
  code,
}: FailExportPartOptions) {
  const db = yield* PrismaService;

  yield* markPartFailed({ partId, code });

  const part = yield* db.chatImportExportPart.findUnique({
    where: { id: partId },
    select: { importId: true },
  });

  yield* Option.match(Option.fromNullable(part), {
    onNone: () => Effect.void,
    onSome: ({ importId }) => completeMessagesIfDone(importId),
  });
});
