import type { ChatEntryRow } from "./chatRows";
import type { ChatReadDirection, ChatScope } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { CHAT_ENTRY_SELECT, loadChatSlice } from "./chatRows";
import { ChatAnchor } from "./types";

export const entryKeyWhere = (key: string) =>
  ({ OR: [{ id: key }, { messageId: key }] }) satisfies Prisma.CircleStreamEntryWhereInput;

export const findChatEntry = Effect.fn("ai.ReadCircleChat.findEntry")(function* (
  where: Prisma.CircleStreamEntryWhereInput,
) {
  const db = yield* PrismaService;

  const row = yield* db.circleStreamEntry.findFirst({ where, select: CHAT_ENTRY_SELECT });

  return Option.fromNullable(row);
});

export const entryAnchor = (row: ChatEntryRow) =>
  ChatAnchor.Bounded({
    before: { id: { lt: row.id } },
    after: { id: { gt: row.id } },
    center: Option.some(row),
  });

export const sinceAnchor = (since: Date) =>
  ChatAnchor.Bounded({
    before: { createdAt: { lt: since } },
    after: { createdAt: { gte: since } },
    center: Option.none(),
  });

export const watermarkAnchor = (watermark: string) =>
  ChatAnchor.Bounded({
    before: { id: { lte: watermark } },
    after: { id: { gt: watermark } },
    center: Option.none(),
  });

export interface ReadChatWindowOptions {
  readonly scope: ChatScope;
  readonly anchor: ChatAnchor;
  readonly direction: ChatReadDirection;
  readonly limit: number;
}

export const readChatWindow = Effect.fn("ai.ReadCircleChat.window")(function* ({
  scope,
  anchor,
  direction,
  limit,
}: ReadChatWindowOptions) {
  return yield* ChatAnchor.$match(anchor, {
    Latest: () =>
      Effect.map(
        loadChatSlice({ where: scope.entryWhere, side: "before", take: limit }),
        ({ rows, more }) => ({
          rows,
          earlier: more,
          later: false,
        }),
      ),
    Bounded: ({ before, after, center }) => {
      const centered = direction === "around" ? Option.toArray(center) : [];
      const room = limit - centered.length;
      const olderTake = Match.value(direction).pipe(
        Match.when("before", () => room),
        Match.when("after", () => 0),
        Match.when("around", () => Math.ceil(room / 2)),
        Match.exhaustive,
      );
      const skipped = Option.isSome(center) && direction !== "around";

      return Effect.map(
        Effect.all(
          [
            loadChatSlice({
              where: { AND: [scope.entryWhere, before] },
              side: "before",
              take: olderTake,
            }),
            loadChatSlice({
              where: { AND: [scope.entryWhere, after] },
              side: "after",
              take: room - olderTake,
            }),
          ],
          { concurrency: "unbounded" },
        ),
        ([older, newer]) => ({
          rows: [...older.rows, ...centered, ...newer.rows],
          earlier: older.more || (skipped && direction === "after"),
          later: newer.more || (skipped && direction === "before"),
        }),
      );
    },
  });
});
