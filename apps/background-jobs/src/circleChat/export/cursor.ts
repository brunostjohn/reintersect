import type { ExportCursor, ExportFeed, PageRow } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { START_CURSOR } from "./layout.ts";

export const cursorOf = ({ id, at }: PageRow) => ({ at: at.toISOString(), key: id });

export interface CursorTarget {
  readonly organizationId: string;
  readonly feed: ExportFeed;
}

export const loadCursor = Effect.fn("circleChat.export.loadCursor")(function* ({
  organizationId,
  feed,
}: CursorTarget) {
  const db = yield* PrismaService;

  const row = yield* db.structuringExportCursor.findUnique({
    where: { organizationId_feed: { organizationId, feed } },
    select: { cursorAt: true, cursorKey: true },
  });

  return Option.match(Option.fromNullable(row), {
    onNone: () => START_CURSOR,
    onSome: ({ cursorAt, cursorKey }) => ({ at: cursorAt.toISOString(), key: cursorKey }),
  });
});

export interface SaveCursorOptions extends CursorTarget {
  readonly cursor: ExportCursor;
}

export const saveCursor = Effect.fn("circleChat.export.saveCursor")(function* ({
  organizationId,
  feed,
  cursor,
}: SaveCursorOptions) {
  const db = yield* PrismaService;

  const position = { cursorAt: new Date(cursor.at), cursorKey: cursor.key };

  yield* db.structuringExportCursor.upsert({
    where: { organizationId_feed: { organizationId, feed } },
    create: { organizationId, feed, ...position },
    update: position,
  });
});
