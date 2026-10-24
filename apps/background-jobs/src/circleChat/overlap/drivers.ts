import type { CardAuthor, DriverSkip, OverlapDrivers, OverlapSide } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, Option, Order, pipe } from "effect";
import { mentionableMembers } from "#circleChat/proactive/budgets";

export const OVERLAP_DRIVERS_PER_SIDE = 2;

export const OVERLAP_DRIVERS_TOTAL = 3;

type DriverSide = keyof OverlapDrivers;

interface SidedAuthor extends CardAuthor {
  readonly side: DriverSide;
}

const byActivity = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ messageCount }: CardAuthor) => messageCount)),
  Order.mapInput(Order.string, ({ memberId }: CardAuthor) => memberId),
);

const memberIds = (authors: ReadonlyArray<CardAuthor>) =>
  Array.map(authors, ({ memberId }) => memberId);

const topAuthors = (authors: ReadonlyArray<CardAuthor>, side: DriverSide) =>
  pipe(
    authors,
    Array.filter(({ messageCount }) => messageCount > 0),
    Array.sort(byActivity),
    Array.take(OVERLAP_DRIVERS_PER_SIDE),
    Array.map((author): SidedAuthor => ({ ...author, side })),
  );

export interface PickDriversOptions {
  readonly source: ReadonlyArray<CardAuthor>;
  readonly other: ReadonlyArray<CardAuthor>;
}

export const pickDrivers = ({ source, other }: PickDriversOptions) => {
  const top = { source: topAuthors(source, "source"), other: topAuthors(other, "other") };

  if (
    Array.isNonEmptyReadonlyArray(Array.intersection(memberIds(top.source), memberIds(top.other)))
  ) {
    return Either.left<DriverSkip>("same_driver");
  }

  const kept = pipe(
    [...top.source, ...top.other],
    Array.sort(byActivity),
    Array.take(OVERLAP_DRIVERS_TOTAL),
  );
  const sideOf = (side: DriverSide) =>
    memberIds(Array.filter(kept, (author) => author.side === side));

  return Either.right<OverlapDrivers>({ source: sideOf("source"), other: sideOf("other") });
};

export interface LoadDriversOptions {
  readonly source: OverlapSide;
  readonly other: OverlapSide;
  readonly nowMs: number;
}

export const loadDrivers = Effect.fn("circleChat.overlap.drivers")(function* ({
  source,
  other,
  nowMs,
}: LoadDriversOptions) {
  const db = yield* PrismaService;

  const authors = yield* db.conversationMember.findMany({
    where: { postId: { in: [source.postId, other.postId] }, messageCount: { gt: 0 } },
    select: { postId: true, memberId: true, messageCount: true },
  });
  const authorsOf = ({ postId }: OverlapSide) =>
    Array.filter(authors, (author) => author.postId === postId);
  const picked = pickDrivers({ source: authorsOf(source), other: authorsOf(other) });

  if (Either.isLeft(picked)) return picked;

  const [joined, mentions] = yield* Effect.all(
    [
      db.teamMember.findMany({
        where: {
          disabled: false,
          joinedAt: { not: null },
          member: { deactivated: false },
          OR: [
            { teamId: source.scope.teamId, memberId: { in: [...picked.right.source] } },
            { teamId: other.scope.teamId, memberId: { in: [...picked.right.other] } },
          ],
        },
        select: { teamId: true, memberId: true },
      }),
      mentionableMembers({
        organizationId: source.scope.organizationId,
        postId: Option.none(),
        nowMs,
        memberIds: [...picked.right.source, ...picked.right.other],
      }),
    ],
    { concurrency: 2 },
  );
  const usable = ({ scope }: OverlapSide, ids: ReadonlyArray<string>) =>
    Array.filter(
      ids,
      (memberId) =>
        Array.contains(mentions.mentionable, memberId) &&
        Array.some(joined, (row) => row.teamId === scope.teamId && row.memberId === memberId),
    );
  const drivers = {
    source: usable(source, picked.right.source),
    other: usable(other, picked.right.other),
  };

  if (
    !(Array.isNonEmptyReadonlyArray(drivers.source) && Array.isNonEmptyReadonlyArray(drivers.other))
  ) {
    return Either.left<DriverSkip>("no_drivers");
  }

  return Either.right<OverlapDrivers>(drivers);
});
