import type { ExportCursor, ExportPart, FeedContext, FeedTarget, PageRow } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Number, Option } from "effect";
import { markExported } from "./archive.ts";
import { cursorOf, loadCursor, saveCursor } from "./cursor.ts";
import { feedPageRows, feedRecords } from "./feeds.ts";
import { partKey, runPrefix, ulidAt } from "./layout.ts";
import { EXPORT_PAGE_PAUSE, EXPORT_PAGE_ROWS, EXPORT_PART_ROWS } from "./limits.ts";
import { uploadPart, writeManifest } from "./upload.ts";

interface CollectedPart {
  readonly cursor: ExportCursor;
  readonly rows: ReadonlyArray<PageRow>;
  readonly records: ReadonlyArray<unknown>;
  readonly exhausted: boolean;
}

interface CollectPartOptions {
  readonly target: FeedTarget;
  readonly context: FeedContext;
  readonly cursor: ExportCursor;
}

const collectPart = ({ target, context, cursor }: CollectPartOptions) =>
  Effect.iterate(
    { cursor, rows: Array.empty<PageRow>(), records: Array.empty<unknown>(), exhausted: false },
    {
      while: (part: CollectedPart) => !part.exhausted && part.rows.length < EXPORT_PART_ROWS,
      body: (part) =>
        Effect.gen(function* () {
          const page = yield* feedPageRows(target.feed, {
            scope: target.scope,
            cursor: part.cursor,
            settleBefore: target.settleBefore,
            settleKey: ulidAt(Date.parse(target.settleBefore)),
            limit: EXPORT_PAGE_ROWS,
          });

          if (!Array.isNonEmptyReadonlyArray(page)) return { ...part, exhausted: true };

          const records: ReadonlyArray<unknown> = yield* feedRecords({
            feed: target.feed,
            ids: Array.map(page, ({ id }) => id),
            context,
          });

          yield* Effect.sleep(EXPORT_PAGE_PAUSE);

          return {
            cursor: cursorOf(Array.lastNonEmpty(page)),
            rows: Array.appendAll(part.rows, page),
            records: Array.appendAll(part.records, records),
            exhausted: page.length < EXPORT_PAGE_ROWS,
          };
        }),
    },
  );

interface CommitPartOptions {
  readonly target: FeedTarget;
  readonly collected: CollectedPart;
  readonly key: string;
}

const commitPart = Effect.fn("circleChat.export.commitPart")(function* ({
  target,
  collected,
  key,
}: CommitPartOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.all([
      saveCursor({
        organizationId: target.scope.organizationId,
        feed: target.feed,
        cursor: collected.cursor,
      }),
      markExported({ feed: target.feed, ids: Array.map(collected.rows, ({ id }) => id), key }),
    ]),
  );
});

interface FeedProgress {
  readonly cursor: ExportCursor;
  readonly parts: ReadonlyArray<ExportPart>;
  readonly done: boolean;
}

export interface ExportFeedOptions {
  readonly target: FeedTarget;
  readonly context: FeedContext;
}

export const exportFeed = Effect.fn("circleChat.export.feed")(function* ({
  target,
  context,
}: ExportFeedOptions) {
  const cursorBefore = yield* loadCursor({
    organizationId: target.scope.organizationId,
    feed: target.feed,
  });
  const prefix = runPrefix(target);
  const { parts } = yield* Effect.iterate(
    { cursor: cursorBefore, parts: Array.empty<ExportPart>(), done: false },
    {
      while: (progress: FeedProgress) => !progress.done,
      body: (progress) =>
        Effect.gen(function* () {
          const collected = yield* collectPart({ target, context, cursor: progress.cursor });
          const first = Array.head(collected.rows);

          if (Option.isNone(first)) return { ...progress, done: true };

          const part = yield* uploadPart({
            key: partKey(prefix, progress.parts.length),
            records: collected.records,
            first: cursorOf(first.value),
            last: collected.cursor,
          });
          const written = Array.append(progress.parts, part);

          yield* writeManifest({ prefix, target, cursorBefore, parts: written });
          yield* commitPart({ target, collected, key: part.key });

          return { cursor: collected.cursor, parts: written, done: collected.exhausted };
        }),
    },
  );
  const rows = Number.sumAll(Array.map(parts, (part) => part.rows));

  yield* Effect.annotateCurrentSpan({ feed: target.feed, rows, parts: parts.length });

  return { feed: target.feed, workspace: target.workspace, rows, parts: parts.length };
});
