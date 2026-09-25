import type { MemoryReactionSource } from "@reintersect/agent-memory";
import type { CustomEmojiRef } from "#emoji/customEmojiLegend";
import type { ReactionRow, ReactionSignal } from "#emoji/reactionSignals";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import {
  aggregateReactions,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";

const REACTION_SELECT = {
  emoji: true,
  createdAt: true,
  createdByTeamMember: { select: { memberId: true } },
} as const;

interface ReactionRecord {
  readonly emoji: string;
  readonly createdAt: Date;
  readonly createdByTeamMember: { readonly memberId: string };
}

const reactionRow = ({ emoji, createdAt, createdByTeamMember }: ReactionRecord): ReactionRow => ({
  key: emoji,
  memberId: createdByTeamMember.memberId,
  createdAt,
});

export interface MemberHandleIdentity {
  readonly handle: string;
  readonly memberId: string;
}

export interface PostMemoryReactionsOptions {
  readonly handleByMemberId: HashMap.HashMap<string, string>;
  readonly memberIdentities: ReadonlyArray<MemberHandleIdentity>;
  readonly organizationId: string;
  readonly postId: string;
  readonly replyIds: ReadonlyArray<string>;
}

export const loadPostMemoryReactions = Effect.fn("memory.postReactions")(function* ({
  handleByMemberId,
  memberIdentities,
  organizationId,
  postId,
  replyIds,
}: PostMemoryReactionsOptions) {
  const db = yield* PrismaService;

  const [postReactions, commentReactions] = yield* Effect.all(
    [
      db.teamMessageBoardPostReaction.findMany({ where: { postId }, select: REACTION_SELECT }),
      db.teamMessageBoardPostCommentReaction.findMany({
        where: { commentId: { in: [...replyIds] } },
        select: { ...REACTION_SELECT, commentId: true },
      }),
    ],
    { concurrency: 2 },
  );
  const namesById = yield* resolveReactionEmoji({
    orgId: organizationId,
    keys: Array.map([...postReactions, ...commentReactions], ({ emoji }) => emoji),
  });
  const emojiFor = (key: string) => reactionKeyToShortcode(key, namesById);
  const commentRowsById = pipe(
    Array.groupBy(commentReactions, ({ commentId }) => commentId),
    Record.map(Array.map(reactionRow)),
  );
  const reactionsByMessage = pipe(
    [
      [postId, Array.map(postReactions, reactionRow)] as const,
      ...Record.toEntries(commentRowsById),
    ],
    Array.map(([messageId, rows]) => [messageId, aggregateReactions(rows, emojiFor)] as const),
    Array.filter(([, signals]) => Array.isNonEmptyReadonlyArray(signals)),
  );

  return {
    customEmojiRefs: Array.map(
      Array.fromIterable(namesById),
      ([id, name]): CustomEmojiRef => ({ id, name }),
    ),
    reactionsByMessage: new Map<string, ReadonlyArray<ReactionSignal>>(reactionsByMessage),
    reactorHandleByMemberId: HashMap.union(
      HashMap.fromIterable(
        Array.map(memberIdentities, ({ handle, memberId }) => [memberId, handle] as const),
      ),
      handleByMemberId,
    ),
  };
});

export type PostMemoryReactions = Effect.Effect.Success<ReturnType<typeof loadPostMemoryReactions>>;

export interface MemoryReactionFieldsOptions {
  readonly messageId: string;
  readonly reactions: PostMemoryReactions;
}

export const memoryReactionFields = ({ messageId, reactions }: MemoryReactionFieldsOptions) =>
  pipe(
    Option.fromNullable(reactions.reactionsByMessage.get(messageId)),
    Option.map((signals) =>
      Array.map(
        signals,
        ({ emoji, count, memberIds }): MemoryReactionSource => ({
          emoji,
          count,
          by: Array.filterMap(memberIds, (memberId) =>
            HashMap.get(reactions.reactorHandleByMemberId, memberId),
          ),
        }),
      ),
    ),
    Option.match({
      onNone: () => ({}),
      onSome: (sources) => ({ reactions: sources }),
    }),
  );
