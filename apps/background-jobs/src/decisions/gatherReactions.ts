import type { CustomEmojiRef } from "#emoji/customEmojiLegend";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import {
  aggregateReactions,
  type ReactionRow,
  type ReactionSignal,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";

export const DECISION_REACTION_QUERY = {
  where: { createdByTeamMemberId: { not: null } },
  select: {
    emoji: true,
    createdAt: true,
    createdByTeamMember: { select: { memberId: true } },
  },
} as const;

export interface DecisionReactionRecord {
  readonly emoji: string;
  readonly createdAt: Date;
  readonly createdByTeamMember: { readonly memberId: string } | null;
}

interface ReactedMessage {
  readonly id: string;
  readonly reactions: ReadonlyArray<DecisionReactionRecord>;
}

interface GatherDecisionReactionsOptions {
  readonly orgId: string;
  readonly post: ReactedMessage;
  readonly comments: ReadonlyArray<ReactedMessage>;
}

const reactionRows = (message: ReactedMessage) =>
  Array.filterMap(message.reactions, (reaction) =>
    Option.map(
      Option.fromNullable(reaction.createdByTeamMember),
      ({ memberId }): ReactionRow => ({
        key: reaction.emoji,
        memberId,
        createdAt: reaction.createdAt,
      }),
    ),
  );

export const gatherDecisionReactions = Effect.fn("decision.gatherReactions")(function* ({
  orgId,
  post,
  comments,
}: GatherDecisionReactionsOptions) {
  const rowsByMessage = Array.map([post, ...comments], (message) => ({
    messageId: message.id,
    rows: reactionRows(message),
  }));
  const namesById = yield* resolveReactionEmoji({
    orgId,
    keys: Array.flatMap(rowsByMessage, ({ rows }) => Array.map(rows, (row) => row.key)),
  });

  const signals = Array.filterMap(rowsByMessage, ({ messageId, rows }) =>
    Option.map(
      Option.liftPredicate(
        aggregateReactions(rows, (key) => reactionKeyToShortcode(key, namesById)),
        Array.isNonEmptyReadonlyArray,
      ),
      (present) => [messageId, present] as const,
    ),
  );

  return {
    signalsByMessageId: HashMap.fromIterable(signals),
    reactorMemberIds: pipe(
      signals,
      Array.flatMap(([, present]) => Array.flatMap(present, (signal) => signal.memberIds)),
      Array.dedupe,
    ),
    customEmojiRefs: Array.map(
      Array.fromIterable(namesById),
      ([id, name]): CustomEmojiRef => ({ id, name }),
    ),
  };
});

interface MessageReactionsOptions {
  readonly signals: HashMap.HashMap<string, ReadonlyArray<ReactionSignal>>;
  readonly messageId: string;
  readonly memberIds: HashSet.HashSet<string>;
}

export const decisionMessageReactions = ({
  signals,
  messageId,
  memberIds,
}: MessageReactionsOptions) =>
  pipe(
    HashMap.get(signals, messageId),
    Option.match({
      onNone: () => ({}),
      onSome: (present) => ({
        reactions: Array.map(present, (signal) => ({
          emoji: signal.emoji,
          count: signal.count,
          memberIds: Array.filter(signal.memberIds, (memberId) => HashSet.has(memberIds, memberId)),
        })),
      }),
    }),
  );
