import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackMessageReaction } from "@reintersect/effect/services";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { shortcodeToUnicode, unicodeToShortcode } from "@reintersect/slack-export";
import { Array, Effect, Either, HashSet, Match, Option, pipe } from "effect";
import { anchorsResolvedConversation } from "#connect/messages/location";
import { registeredReactionItem, registerReaction } from "#connect/reactions/objects";
import { loadSourceReaction, slackReactionName } from "#connect/reactions/source";
import { ReactionItem } from "#connect/reactions/types";
import { mapToTarget } from "#connect/replicas";
import { findSlackMessageReplica } from "#connect/slack/botMessage";
import { SLACK_FOLLOW_REACTION, SLACK_RESOLVED_REACTION } from "#connect/slack/types";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const REACTION_REFUSALS: ReadonlyArray<string> = [
  "missing_scope",
  "invalid_name",
  "message_not_found",
  "too_many_emoji",
  "too_many_reactions",
  "not_reactable",
  "no_reaction",
];

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

const settleRefusal = (error: SlackApiError) =>
  Match.value(error.cause).pipe(
    Match.when(
      {
        _tag: "SlackPlatformCause",
        code: (code: string) => Array.contains(REACTION_REFUSALS, code),
      },
      ({ code }) => Effect.succeed(skipped(code)),
    ),
    Match.orElse(() => Effect.fail(error)),
  );

const canonicalSlackName = (name: string) =>
  Option.getOrElse(Option.flatMap(shortcodeToUnicode(name), unicodeToShortcode), () => name);

const reactedRow = (item: ReactionItem) =>
  ReactionItem.$match(item, {
    Post: ({ postId }) => ({ postId }),
    Reply: ({ commentId }) => ({ commentId }),
  });

const addToSlack = Effect.fn("connect.reactions.slack.add")(function* (
  context: SlackDeliveryContext,
) {
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer, token, channelId } = context;
  const source = yield* loadSourceReaction(delivery.sourceRowId);

  if (Option.isNone(source)) return skipped("source_missing");

  const reaction = source.value;
  const name = slackReactionName(reaction);

  if (Either.isLeft(name)) return skipped(name.left);

  const message = yield* mapToTarget({
    sourceRow: reactedRow(reaction.item),
    targetPeerId: targetPeer.id,
    column: "chatMessageId",
  });

  if (Option.isNone(message)) return skipped(CONNECT_PARENT_NOT_SHARED_CODE);

  yield* registerReaction({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    reactionId: reaction.id,
    itemObjectId: message.value.objectId,
  });

  return yield* slack
    .reactionsAdd({ token, channelId, ts: message.value.rowId, name: name.right })
    .pipe(Effect.as(ApplyOutcome.delivered()), Effect.catchTag("SlackApiError", settleRefusal));
});

const reintersectSlackNames = Effect.fn("connect.reactions.slack.reintersectNames")(function* (
  itemObjectId: string,
) {
  const db = yield* PrismaService;

  const copies = yield* db.connectReplica.findMany({
    where: { objectId: itemObjectId, state: "live" },
    select: { postId: true, commentId: true },
  });
  const memberReaction = { createdByTeamMemberId: { not: null }, actorId: null };
  const onPosts = yield* db.teamMessageBoardPostReaction.findMany({
    where: {
      postId: { in: Array.filterMap(copies, ({ postId }) => Option.fromNullable(postId)) },
      ...memberReaction,
    },
    select: { emoji: true, anchor: true },
  });
  const onReplies = yield* db.teamMessageBoardPostCommentReaction.findMany({
    where: {
      commentId: { in: Array.filterMap(copies, ({ commentId }) => Option.fromNullable(commentId)) },
      ...memberReaction,
    },
    select: { emoji: true, anchor: true },
  });

  return HashSet.fromIterable(
    Array.filterMap([...onPosts, ...onReplies], ({ emoji, anchor }) =>
      Option.flatMap(
        Option.liftPredicate(emoji, () => anchor === null),
        unicodeToShortcode,
      ),
    ),
  );
});

export interface WantedBotReactionsOptions {
  readonly itemObjectId: string;
  readonly slackPeerId: string;
}

const acknowledgementNames = Effect.fn("connect.reactions.slack.acknowledgementNames")(function* ({
  itemObjectId,
  slackPeerId,
}: WantedBotReactionsOptions) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: { objectId: itemObjectId, peerId: slackPeerId } },
    select: { burstState: true },
  });
  const acknowledged = Option.exists(
    Option.fromNullable(replica?.burstState),
    (state) => state.acknowledged,
  );

  return acknowledged ? HashSet.make(SLACK_FOLLOW_REACTION) : HashSet.empty<string>();
});

const resolutionNames = Effect.fn("connect.reactions.slack.resolutionNames")(function* ({
  itemObjectId,
  slackPeerId,
}: WantedBotReactionsOptions) {
  const db = yield* PrismaService;

  const resolved = yield* db.connectReplica.count({
    where: {
      objectId: itemObjectId,
      state: "live",
      peer: { role: "host" },
      post: { is: { currentDecision: { is: { crossable: true } } } },
    },
  });
  const checked = yield* Effect.if(resolved > 0, {
    onTrue: () => Effect.succeed(true),
    onFalse: () => anchorsResolvedConversation({ itemObjectId, chatPeerId: slackPeerId }),
  });

  return checked ? HashSet.make(SLACK_RESOLVED_REACTION) : HashSet.empty<string>();
});

export const wantedBotReactions = Effect.fn("connect.reactions.slack.wantedBotReactions")(
  function* (options: WantedBotReactionsOptions) {
    const members = yield* reintersectSlackNames(options.itemObjectId);
    const acknowledgement = yield* acknowledgementNames(options);
    const resolution = yield* resolutionNames(options);

    return HashSet.union(HashSet.union(members, acknowledgement), resolution);
  },
);

interface StaleReactionsOptions {
  readonly reactions: ReadonlyArray<SlackMessageReaction>;
  readonly botUserId: string;
  readonly wanted: HashSet.HashSet<string>;
}

const staleBotReactions = ({ reactions, botUserId, wanted }: StaleReactionsOptions) =>
  Array.filter(
    reactions,
    ({ name, users, count }) =>
      (Array.contains(users, botUserId) || count > users.length) &&
      !HashSet.has(wanted, canonicalSlackName(name)),
  );

const removeFromSlack = Effect.fn("connect.reactions.slack.remove")(function* (
  context: SlackDeliveryContext,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer, token, channelId } = context;
  const itemObjectId = yield* registeredReactionItem({
    originPeerId: sourcePeer.id,
    reactionId: delivery.sourceRowId,
  });

  if (Option.isNone(itemObjectId)) return skipped("not_mirrored");

  const message = yield* findSlackMessageReplica({
    objectId: itemObjectId.value,
    peerId: targetPeer.id,
  });
  const liveTs = pipe(
    message,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatMessageId }) => Option.fromNullable(chatMessageId)),
  );

  if (Option.isNone(liveTs)) return skipped("not_mirrored");

  const ts = liveTs.value;
  const { botUserId } = yield* db.connectChatInstallation.findUniqueOrThrow({
    where: { id: context.installationId },
    select: { botUserId: true },
  });
  const wanted = yield* wantedBotReactions({
    itemObjectId: itemObjectId.value,
    slackPeerId: targetPeer.id,
  });

  return yield* slack.reactionsGet({ token, channelId, ts }).pipe(
    Effect.map((reactions) => staleBotReactions({ reactions, botUserId, wanted })),
    Effect.tap((stale) =>
      Effect.forEach(stale, ({ name }) => slack.reactionsRemove({ token, channelId, ts, name }), {
        discard: true,
      }),
    ),
    Effect.map((stale) =>
      Array.isNonEmptyReadonlyArray(stale) ? ApplyOutcome.delivered() : skipped("unchanged"),
    ),
    Effect.catchTag("SlackApiError", settleRefusal),
  );
});

export const applyReactionToSlack = (context: SlackDeliveryContext) =>
  Effect.if(context.delivery.op === "delete", {
    onTrue: () => removeFromSlack(context),
    onFalse: () => addToSlack(context),
  });
