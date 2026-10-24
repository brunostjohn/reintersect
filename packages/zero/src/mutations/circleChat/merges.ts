import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { lockCirclePosts, lockWritableCircle } from "#mutations/circleChat/access";
import { circleMessages } from "#mutations/circleChat/groups";
import { placeMessages } from "#mutations/circleChat/placement";
import {
  MergeConversationsArgsSchema,
  UnmergeConversationArgsSchema,
} from "#mutations/circleChat/schemas";
import { personPlacement, recordCorrection } from "#mutations/circleChat/serverHooks";
import {
  insertConversationAnchor,
  insertConversationSurface,
  removeConversationAnchors,
  surfaceTitle,
} from "#mutations/circleChat/surface";
import { adjustTeamHeadCounters } from "#mutations/circleState";

interface MergeablePost {
  readonly id: string;
  readonly teamId: string;
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly appStreamId: string | null;
  readonly fromChat: boolean;
  readonly promotedAt: number | null;
  readonly createdAt: number;
}

const countedInTeam = (post: MergeablePost) =>
  (post.appStreamId === null && !post.fromChat) || post.promotedAt !== null;

interface RetireMergedConversationOptions {
  readonly post: MergeablePost;
  readonly targetPostId: string;
  readonly now: number;
}

export const retireMergedConversation = Effect.fn("circleChat.retireMergedConversation.client")(
  function* ({ post, targetPostId, now }: RetireMergedConversationOptions) {
    const tx = yield* TransactionService;

    const feedEvent = yield* tx
      .run(builder.teamMessageBoardEvent.where("postId", "=", post.id).one())
      .pipe(Effect.map(Option.fromNullable));

    yield* tx.mutate.teamMessageBoardPost.update({
      id: post.id,
      mergedIntoPostId: targetPostId,
      updatedAt: now,
    });
    yield* removeConversationAnchors(post.id);
    yield* Effect.transposeMapOption(feedEvent, ({ id }) =>
      tx.mutate.teamMessageBoardEvent.delete({ id }),
    );
    yield* adjustTeamHeadCounters({
      teamId: post.teamId,
      postDelta: countedInTeam(post) ? -1 : 0,
      eventDelta: Option.isSome(feedEvent) ? -1 : 0,
    });
  },
);

interface RestoreMergedConversationOptions {
  readonly post: MergeablePost;
  readonly now: number;
}

export const restoreMergedConversation = Effect.fn("circleChat.restoreMergedConversation.client")(
  function* ({ post, now }: RestoreMergedConversationOptions) {
    const tx = yield* TransactionService;

    const feedEventId = Option.liftPredicate(deterministicUlid(post.createdAt, post.id), () =>
      countedInTeam(post),
    );

    yield* tx.mutate.teamMessageBoardPost.update({
      id: post.id,
      mergedIntoPostId: null,
      updatedAt: now,
    });
    yield* Effect.transposeMapOption(feedEventId, (id) =>
      tx.mutate.teamMessageBoardEvent.insert({
        id,
        teamId: post.teamId,
        postId: post.id,
        sortPath: id,
        activitySortPath: id,
      }),
    );
    yield* adjustTeamHeadCounters({
      teamId: post.teamId,
      postDelta: countedInTeam(post) ? 1 : 0,
      eventDelta: Option.isSome(feedEventId) ? 1 : 0,
    });

    const card = yield* tx.run(builder.conversationCard.where("id", "=", post.id).one());

    yield* Effect.if(card === undefined, {
      onTrue: () =>
        insertConversationSurface({
          engaged: false,
          postId: post.id,
          teamId: post.teamId,
          ...surfaceTitle(post),
          createdAt: post.createdAt,
          feedEventId: Option.getOrNull(feedEventId),
          participantMemberIds: [],
        }),
      onFalse: () =>
        insertConversationAnchor({
          postId: post.id,
          teamId: post.teamId,
          feedEventId: Option.getOrNull(feedEventId),
          createdAt: post.createdAt,
        }),
    });
  },
);

export const circleChatMergeMutators = {
  mergeConversations: defineEffectMutator(
    MergeConversationsArgsSchema,
    Effect.fn("circleChat.mergeConversations.client")(function* ({
      args: { teamId, sourcePostId, targetPostId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const posts = yield* lockCirclePosts(teamId, [sourcePostId, targetPostId]);
      const source = yield* Array.findFirst(posts, (post) => post.id === sourcePostId);

      if (Array.some(posts, (post) => post.mergedIntoPostId != null)) {
        return yield* new InvalidArgumentException({
          message: "That conversation was already merged",
          argumentName: "sourcePostId",
        });
      }

      const sourceCall = yield* tx.run(builder.call.where("postId", "=", sourcePostId).one());

      if (source.currentDecisionId !== null || sourceCall !== undefined) {
        return yield* new InvalidArgumentException({
          message: "A conversation with a decision or a call can't be merged",
          argumentName: "sourcePostId",
        });
      }

      const roots = yield* tx.run(
        builder.teamMessageBoardPostComment
          .where("postId", "=", sourcePostId)
          .where("repliesToId", "IS", null),
      );
      const messageIds = Array.map(roots, ({ id }) => id);
      const sourceCard = yield* tx.run(
        builder.conversationCard.where("id", "=", sourcePostId).one(),
      );

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "merge",
        actorId: ctx.memberId,
        messageIds,
        fromPostId: sourcePostId,
        toPostId: targetPostId,
        cardRevision: sourceCard?.revision ?? null,
      });

      const placed = yield* placeMessages({
        teamId,
        messageIds,
        toPostId: targetPostId,
        filing: "corrected",
        log: personPlacement(correctionId, ctx.memberId),
      });

      yield* retireMergedConversation({ post: source, targetPostId, now });

      return { ...placed, sourcePostId, targetPostId };
    }),
  ),
  unmergeConversation: defineEffectMutator(
    UnmergeConversationArgsSchema,
    Effect.fn("circleChat.unmergeConversation.client")(function* ({
      args: { teamId, postId, messageIds, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const merged = yield* tx
        .run(
          builder.teamMessageBoardPost.where("id", "=", postId).where("teamId", "=", teamId).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const targetPostId = yield* Option.match(Option.fromNullable(merged.mergedIntoPostId), {
        onNone: () =>
          Effect.fail(
            new InvalidArgumentException({
              message: "That conversation isn't merged",
              argumentName: "postId",
            }),
          ),
        onSome: Effect.succeed,
      });
      const posts = yield* lockCirclePosts(teamId, [postId, targetPostId]);
      const source = yield* Array.findFirst(posts, (post) => post.id === postId);
      const messages = yield* tx.run(circleMessages(teamId).where("id", "IN", [...messageIds]));

      if (
        messages.length !== messageIds.length ||
        Array.some(messages, (message) => message.postId !== targetPostId)
      ) {
        return yield* new InvalidArgumentException({
          message: "Messages from that merge have moved since, so it can't be undone",
          argumentName: "messageIds",
        });
      }

      const targetCard = yield* tx.run(
        builder.conversationCard.where("id", "=", targetPostId).one(),
      );

      yield* restoreMergedConversation({ post: source, now });
      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "unmerge",
        actorId: ctx.memberId,
        messageIds,
        fromPostId: targetPostId,
        toPostId: postId,
        cardRevision: targetCard?.revision ?? null,
      });

      const placed = yield* placeMessages({
        teamId,
        messageIds,
        toPostId: postId,
        filing: "corrected",
        log: personPlacement(correctionId, ctx.memberId),
      });

      return { ...placed, postId, targetPostId };
    }),
  ),
};
