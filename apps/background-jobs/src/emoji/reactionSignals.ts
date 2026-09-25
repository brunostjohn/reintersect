import { PrismaService } from "@reintersect/database";
import { ReactionKeyFromString } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, Order, pipe, Record, Schema } from "effect";

export const REACTION_SIGNAL_MAX_EMOJI = 8;

export const REACTION_SIGNAL_MAX_MEMBERS = 12;

export interface ReactionRow {
  readonly key: string;
  readonly memberId: string;
  readonly createdAt: Date;
}

export interface ReactionSignal {
  readonly emoji: string;
  readonly count: number;
  readonly memberIds: ReadonlyArray<string>;
}

const decodeReactionKeyOption = Schema.decodeOption(ReactionKeyFromString);

export const reactionKeyToShortcode = (key: string, namesById: ReadonlyMap<string, string>) =>
  Option.flatMap(decodeReactionKeyOption(key), (decoded) =>
    Match.value(decoded).pipe(
      Match.tag("unicode", ({ emoji }) => Option.some(emoji)),
      Match.tag("custom", ({ customEmojiId }) =>
        Option.map(Option.fromNullable(namesById.get(customEmojiId)), (name) => `:${name}:`),
      ),
      Match.exhaustive,
    ),
  );

const customEmojiIdOf = (key: string) =>
  Option.flatMap(decodeReactionKeyOption(key), (decoded) =>
    decoded._tag === "custom" ? Option.some(decoded.customEmojiId) : Option.none(),
  );

interface ResolveReactionEmojiOptions {
  readonly orgId: string;
  readonly keys: ReadonlyArray<string>;
}

export const resolveReactionEmoji = Effect.fn("customEmoji.resolveReactionEmoji")(function* ({
  orgId,
  keys,
}: ResolveReactionEmojiOptions) {
  const db = yield* PrismaService;

  const ids = pipe(keys, Array.filterMap(customEmojiIdOf), Array.dedupe);

  if (Array.isEmptyReadonlyArray(ids)) {
    return new Map<string, string>();
  }

  const rows = yield* db.customEmoji.findMany({
    where: { organizationId: orgId, id: { in: ids } },
    select: { id: true, name: true },
  });

  return new Map(Array.map(rows, (row) => [row.id, row.name] as const));
});

interface ReactionGroup {
  readonly emoji: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly earliest: Date;
}

const byCreatedAt = Order.mapInput(Order.Date, (row: ReactionRow) => row.createdAt);

const byStrongestSignal = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (group: ReactionGroup) => group.memberIds.length)),
  Order.mapInput(Order.Date, (group: ReactionGroup) => group.earliest),
);

export const aggregateReactions = (
  rows: ReadonlyArray<ReactionRow>,
  emojiFor: (key: string) => Option.Option<string>,
): ReadonlyArray<ReactionSignal> =>
  pipe(
    Array.sort(rows, byCreatedAt),
    Array.filterMap((row) => Option.map(emojiFor(row.key), (emoji) => ({ ...row, emoji }))),
    Array.groupBy((row) => row.emoji),
    Record.values,
    Array.map(
      (group): ReactionGroup => ({
        emoji: group[0].emoji,
        memberIds: Array.dedupe(Array.map(group, (row) => row.memberId)),
        earliest: group[0].createdAt,
      }),
    ),
    Array.sort(byStrongestSignal),
    Array.take(REACTION_SIGNAL_MAX_EMOJI),
    Array.map(({ emoji, memberIds }) => ({
      emoji,
      count: memberIds.length,
      memberIds: Array.take(memberIds, REACTION_SIGNAL_MAX_MEMBERS),
    })),
  );
