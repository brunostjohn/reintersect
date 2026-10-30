import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, Schema } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { HISTORY_PROMISE_PAGE } from "#dmExtras/constants";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { extractCircleBatch } from "./circleChatExtract.ts";
import { HISTORY_PROMISE_LOOKBACK } from "./history.ts";

const HistoryCursorSchema = Schema.parseJson(
  Schema.Struct({ teamId: Schema.String, atMs: Schema.Number, id: Schema.String }),
);

type HistoryCursor = typeof HistoryCursorSchema.Type;

const encodeCursor = Schema.encode(HistoryCursorSchema);

const nextChatCircle = Effect.fn("dmExtras.promises.importHistory.nextCircle")(function* (
  importId: string,
  after: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const team = yield* db.team.findFirst({
    where: {
      kind: "chat",
      chatArchiveMessages: { some: { importId, commentId: { not: null } } },
      ...Option.match(after, { onNone: () => ({}), onSome: (teamId) => ({ id: { gt: teamId } }) }),
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  return Option.map(Option.fromNullable(team), ({ id }) => id);
});

interface HistoryWindow {
  readonly importId: string;
  readonly sinceMs: number;
  readonly nowMs: number;
}

const circleStart = (window: HistoryWindow, after: Option.Option<string>) =>
  Effect.map(nextChatCircle(window.importId, after), (teamId) =>
    Option.map(teamId, (id): HistoryCursor => ({ teamId: id, atMs: window.sinceMs, id: "" })),
  );

const loadPage = Effect.fn("dmExtras.promises.importHistory.page")(function* (
  window: HistoryWindow,
  cursor: HistoryCursor,
) {
  const db = yield* PrismaService;

  const at = new Date(cursor.atMs);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      teamId: cursor.teamId,
      streamEntry: { isNot: null },
      saidAt: null,
      chatArchiveMessage: { is: { importId: window.importId } },
      createdAt: { gte: new Date(window.sinceMs), lte: new Date(window.nowMs) },
      OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: cursor.id } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: HISTORY_PROMISE_PAGE,
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const full = rows.length === HISTORY_PROMISE_PAGE;
  const next = yield* Option.match(
    Option.filter(Array.last(rows), () => full),
    {
      onSome: (last) =>
        Effect.succeed(
          Option.some<HistoryCursor>({
            teamId: cursor.teamId,
            atMs: last.createdAt.getTime(),
            id: last.id,
          }),
        ),
      onNone: () => circleStart(window, Option.some(cursor.teamId)),
    },
  );

  return { rows, next };
});

export interface ImportHistoryPromisesOptions {
  readonly importId: string;
  readonly cursor?: string;
}

const openPage = Effect.fn("dmExtras.promises.importHistory.open")(function* ({
  importId,
  cursor,
}: ImportHistoryPromisesOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const window = {
    importId,
    sinceMs: nowMs - Duration.toMillis(HISTORY_PROMISE_LOOKBACK),
    nowMs,
  };
  const start = yield* Option.match(Option.fromNullable(cursor), {
    onNone: () => circleStart(window, Option.none()),
    onSome: (encoded) =>
      Schema.decodeUnknown(HistoryCursorSchema)(encoded).pipe(
        Effect.orDie,
        Effect.map(Option.some),
      ),
  });

  return yield* Effect.transposeMapOption(start, (current) =>
    Effect.map(loadPage(window, current), (page) => ({ ...page, cursor: current, nowMs })),
  );
});

const scheduleNext = Effect.fn("dmExtras.promises.importHistory.scheduleNext")(function* (
  importId: string,
  next: Option.Option<HistoryCursor>,
) {
  const scheduling = yield* ChatImportScheduling;

  yield* Effect.transposeMapOption(next, (cursor) =>
    Effect.flatMap(encodeCursor(cursor).pipe(Effect.orDie), (encoded) =>
      scheduling.historyPromises({ importId, cursor: encoded }),
    ),
  );
});

export const runImportHistoryPromises = Effect.fn("dmExtras.promises.importHistory.run")(function* (
  options: ImportHistoryPromisesOptions,
) {
  const page = yield* openPage(options);

  if (Option.isNone(page)) return 0;

  const { rows, next, cursor, nowMs } = page.value;
  const created = yield* Option.match(Array.last(rows), {
    onNone: () => Effect.succeed(0),
    onSome: (last) =>
      extractCircleBatch({
        teamId: cursor.teamId,
        rows: Array.map(rows, toStructuringMessage),
        cursor: { at: new Date(cursor.atMs), id: cursor.id },
        requestKey: `chat-import-history-promises:${options.importId}:${cursor.teamId}:${last.id}`,
        nowMs,
        timing: "history",
      }),
  });

  yield* scheduleNext(options.importId, next);
  yield* Effect.annotateCurrentSpan({
    "chat_import.history_promises.messages": rows.length,
    "chat_import.history_promises.created": created,
  });

  return created;
});

export const skipImportHistoryPromisesPage = Effect.fn("dmExtras.promises.importHistory.skip")(
  function* (options: ImportHistoryPromisesOptions) {
    const page = yield* openPage(options);

    yield* Effect.transposeMapOption(page, ({ next }) => scheduleNext(options.importId, next));
  },
);
