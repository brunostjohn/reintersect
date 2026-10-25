import type { Prisma } from "@reintersect/database";
import type {
  JudgedPair,
  OverlapBlock,
  OverlapNote,
  PairGrowth,
  PairHistory,
  PassLogRow,
} from "./types.ts";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Array, Duration, HashSet, Option, Order, pipe, Record, Schema } from "effect";
import { SameTopicAnswerSchema } from "#circleChat/proactive/prompts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { OverlapLogInputSchema } from "./types.ts";

export const OVERLAP_NOTE_COOLDOWN = Duration.days(14);

export const OVERLAP_JUDGED_COOLDOWN = Duration.days(3);

export const OVERLAP_REVIVE_MESSAGES = 5;

export const isJudgedRelation = Schema.is(SameTopicAnswerSchema.fields.relation);

export const PERSON_MESSAGE_WHERE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  author: { kind: "member" },
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const within = (nowMs: number, window: Duration.Duration) => (atMs: number) =>
  atMs > nowMs - Duration.toMillis(window);

export const lastNoteAt = ({ notes }: Pick<PairHistory, "notes">) =>
  Array.match(
    Array.map(notes, ({ atMs }) => atMs),
    {
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (times) => Option.some(Array.max(times, Order.number)),
    },
  );

const revived = (growth: Option.Option<PairGrowth>) =>
  Option.exists(
    growth,
    ({ source, other }) => source >= OVERLAP_REVIVE_MESSAGES && other >= OVERLAP_REVIVE_MESSAGES,
  );

export const pairBlock = (history: PairHistory, nowMs: number) => {
  const last = lastNoteAt(history);
  const rules: ReadonlyArray<readonly [OverlapBlock, boolean]> = [
    ["linked", history.linked],
    ["dismissed_link", history.dismissedLink],
    ["dismissed", Array.some(history.notes, ({ rejected }) => rejected)],
    ["shared_active", history.sharedActive],
    ["judged_recently", Array.some(history.judgedAtMs, within(nowMs, OVERLAP_JUDGED_COOLDOWN))],
    ["recent", Option.exists(last, within(nowMs, OVERLAP_NOTE_COOLDOWN))],
    ["quiet", Option.isSome(last) && !revived(history.growth)],
  ];

  return Option.map(
    Array.findFirst(rules, ([, hit]) => hit),
    ([block]) => block,
  );
};

const isOpener = ({ postId, messageId }: OverlapNote) =>
  sharedConversationIds(postId).openerMessageId === messageId;

export const noteLink = (note: OverlapNote) =>
  isOpener(note)
    ? { shared: note.postId, side: note.relatedPostId }
    : { shared: note.relatedPostId, side: note.postId };

export const sidesByShared = (notes: ReadonlyArray<OverlapNote>) =>
  pipe(
    Array.map(notes, noteLink),
    Array.groupBy(({ shared }) => shared),
    Record.map((links) => HashSet.fromIterable(Array.map(links, ({ side }) => side))),
  );

export type SharedSides = ReturnType<typeof sidesByShared>;

export interface PairOptions {
  readonly sides: SharedSides;
  readonly sourcePostId: string;
  readonly otherPostId: string;
}

export const pairSharedIds = ({ sides, sourcePostId, otherPostId }: PairOptions) =>
  Record.keys(
    Record.filter(
      sides,
      (linked) => HashSet.has(linked, sourcePostId) && HashSet.has(linked, otherPostId),
    ),
  );

export const linkedDirectly = ({ sides, sourcePostId, otherPostId }: PairOptions) =>
  Option.exists(Record.get(sides, sourcePostId), HashSet.has(otherPostId)) ||
  Option.exists(Record.get(sides, otherPostId), HashSet.has(sourcePostId));

export const isPairOf =
  (sourcePostId: string, otherPostId: string) =>
  ({ postIds: [a, b] }: JudgedPair) =>
    (a === sourcePostId && b === otherPostId) || (a === otherPostId && b === sourcePostId);

export const judgedPairs = (rows: ReadonlyArray<PassLogRow>) =>
  Array.flatMap(rows, ({ input, createdAt }) =>
    Option.match(Schema.decodeUnknownOption(OverlapLogInputSchema)(input), {
      onNone: () => Array.empty<JudgedPair>(),
      onSome: ({ source, pairs }) =>
        Array.map(
          pairs,
          ({ postId, result }): JudgedPair => ({
            postIds: [source.postId, postId],
            result,
            atMs: createdAt.getTime(),
          }),
        ),
    }),
  );
