import type {
  CircleMessageRow,
  PlacementFiling,
  PlacementLogContext,
  PlacementResult,
  SkippedPlacement,
  ThreadGroup,
} from "#mutations/circleChat/types";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, Order, pipe } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException } from "#effect/errors";
import { maxActivityId } from "#mutations/activity";
import { groupMessages, selectPlacementGroups } from "#mutations/circleChat/groups";
import { touchConversation } from "#mutations/circleChat/participants";
import { recountSourceConversations } from "#mutations/circleChat/recount";
import {
  adjustPlacedPost,
  removeReplyRows,
  repointServerRows,
} from "#mutations/circleChat/replyRows";
import { logPlacements } from "#mutations/circleChat/serverHooks";
import { computeEventPlacement } from "#mutations/comment.utils";
import { lockPostRow, lockTeamRow } from "#mutations/locking";

interface DetachFromSourcesOptions {
  readonly messages: ReadonlyArray<CircleMessageRow>;
  readonly now: number;
}

const detachFromSources = Effect.fn("circleChat.detachFromSources.client")(function* ({
  messages,
  now,
}: DetachFromSourcesOptions) {
  const events = yield* removeReplyRows(Array.map(messages, ({ id }) => id));
  const sourcePostIds = pipe(
    messages,
    Array.filterMap((message) => Option.fromNullable(message.postId)),
    Array.dedupe,
  );

  yield* Effect.forEach(
    sourcePostIds,
    (postId) =>
      adjustPlacedPost({
        postId,
        commentDelta: -Array.filter(messages, (message) => message.postId === postId).length,
        eventDelta: -Array.filter(events, (event) => event.rootPostId === postId).length,
        now,
      }),
    { discard: true },
  );
});

interface AttachToTargetOptions {
  readonly teamId: string;
  readonly toPostId: string;
  readonly groups: ReadonlyArray<ThreadGroup>;
  readonly now: number;
}

const attachToTarget = Effect.fn("circleChat.attachToTarget.client")(function* ({
  teamId,
  toPostId,
  groups,
  now,
}: AttachToTargetOptions) {
  const tx = yield* TransactionService;

  const attachments = Array.flatMap(groups, (group) =>
    Array.map(groupMessages(group), (message) => ({
      message,
      repliesToId:
        message.id === group.root.id && group.detach
          ? undefined
          : (message.repliesToId ?? undefined),
    })),
  );
  const placed = yield* Effect.forEach(
    attachments,
    Effect.fn("circleChat.attachMessage.client")(function* ({ message, repliesToId }) {
      const eventId = deterministicUlid(message.createdAt, message.id);
      const placement = yield* computeEventPlacement({
        eventId,
        rootPostId: toPostId,
        repliesToId,
      });

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        kind: "reply",
        rootPostId: toPostId,
        parentId: placement.parentId,
        sortPath: placement.sortPath,
        replyId: message.id,
      });
      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt: message.createdAt,
        teamId,
        postId: toPostId,
        replyId: message.id,
        actorId: message.authorId,
      });

      return { eventId, minted: placement.mintedParent };
    }),
  );
  const latestEventId = Array.reduce(placed, "", (latest, { eventId }) =>
    eventId > latest ? eventId : latest,
  );

  yield* adjustPlacedPost({
    postId: toPostId,
    commentDelta: attachments.length,
    eventDelta: placed.length + Array.filter(placed, ({ minted }) => minted).length,
    now,
  });

  const feedEvent = yield* tx
    .run(builder.teamMessageBoardEvent.where("postId", "=", toPostId).one())
    .pipe(Effect.map(Option.fromNullable));
  const team = yield* tx
    .run(builder.team.where("id", "=", teamId).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(feedEvent, (event) =>
    tx.mutate.teamMessageBoardEvent.update({
      id: event.id,
      activitySortPath: maxActivityId(event.activitySortPath, latestEventId),
    }),
  );
  yield* Effect.transposeMapOption(team, (row) =>
    tx.mutate.team.update({
      id: row.id,
      latestActivityId: maxActivityId(row.latestActivityId, latestEventId),
    }),
  );
  yield* touchConversation({
    postId: toPostId,
    teamId,
    messages: pipe(
      attachments,
      Array.map(({ message }) => message),
      Array.filter((message) => !message.internal),
    ),
  });
});

interface AssertPlaceableOptions {
  readonly teamId: string;
  readonly toPostId: string | null;
  readonly messageIds: ReadonlyArray<string>;
}

const assertPlaceable = Effect.fn("circleChat.assertPlaceable.client")(function* ({
  teamId,
  toPostId,
  messageIds,
}: AssertPlaceableOptions) {
  const tx = yield* TransactionService;

  const target = yield* Effect.transposeMapOption(Option.fromNullable(toPostId), (postId) =>
    tx
      .run(builder.teamMessageBoardPost.where("id", "=", postId).where("teamId", "=", teamId).one())
      .pipe(Effect.andThen(Option.fromNullable)),
  );

  if (Option.exists(target, (post) => post.mergedIntoPostId != null)) {
    return yield* new InvalidArgumentException({
      message: "That conversation was merged into another one",
      argumentName: "toPostId",
    });
  }

  const unfiling = toPostId === null && Array.isNonEmptyReadonlyArray(messageIds);
  const poll = yield* Effect.if(unfiling, {
    onTrue: () => tx.run(builder.poll.where("commentId", "IN", [...messageIds]).one()),
    onFalse: () => Effect.void,
  });

  if (poll !== undefined) {
    return yield* new InvalidArgumentException({
      message: "A message with a poll stays in its conversation",
      argumentName: "messageIds",
    });
  }

  const offStream = yield* Effect.if(unfiling && tx.location === "server", {
    onTrue: () =>
      tx.run(
        builder.teamMessageBoardPostComment
          .where("id", "IN", [...messageIds])
          .where(({ exists, not }) => not(exists("streamEntry")))
          .one(),
      ),
    onFalse: () => Effect.void,
  });

  if (offStream !== undefined) {
    return yield* new InvalidArgumentException({
      message: "A reply that was never in the chat stays in its conversation",
      argumentName: "messageIds",
    });
  }
});

interface PlacementLogEntriesOptions {
  readonly teamId: string;
  readonly log: PlacementLogContext;
  readonly chosen: string | null;
  readonly filing: PlacementFiling;
  readonly movedIds: ReadonlyArray<string>;
  readonly skipped: ReadonlyArray<SkippedPlacement>;
}

export const placementLogEntries = ({
  teamId,
  log,
  chosen,
  filing,
  movedIds,
  skipped,
}: PlacementLogEntriesOptions) => [
  ...Array.map(movedIds, (messageId) => ({
    ...log,
    teamId,
    messageId,
    chosen,
    filing,
    outcome: "applied" as const,
  })),
  ...Array.map(skipped, ({ messageId, reason }) => ({
    ...log,
    teamId,
    messageId,
    chosen,
    filing,
    outcome: reason === "corrected" ? ("skipped_person" as const) : ("skipped_explicit" as const),
  })),
];

export interface PlaceMessagesOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly toPostId: string | null;
  readonly filing: PlacementFiling;
  readonly log: PlacementLogContext;
}

export const placeMessages = Effect.fn("circleChat.placeMessages.client")(function* ({
  teamId,
  messageIds,
  toPostId,
  filing,
  log,
}: PlaceMessagesOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  yield* lockTeamRow(teamId);

  const { groups, skipped } = yield* selectPlacementGroups({
    teamId,
    messageIds,
    toPostId,
    filing,
  });
  const [staying, moving] = Array.partition(
    groups,
    (group) => (group.root.postId ?? null) !== toPostId || group.detach,
  );
  const stayingMessages = Array.flatMap(staying, groupMessages);
  const movingMessages = Array.flatMap(moving, groupMessages);
  const movingIds = Array.map(movingMessages, ({ id }) => id);
  const fromPostIds = pipe(
    movingMessages,
    Array.filterMap((message) => Option.fromNullable(message.postId)),
    Array.dedupe,
  );

  yield* Effect.forEach(
    pipe(
      fromPostIds,
      Array.appendAll(Option.toArray(Option.fromNullable(toPostId))),
      Array.dedupe,
      Array.sort(Order.string),
    ),
    lockPostRow,
    { discard: true },
  );
  yield* assertPlaceable({ teamId, toPostId, messageIds: movingIds });

  yield* Effect.forEach(
    stayingMessages,
    (message) =>
      tx.mutate.teamMessageBoardPostComment.update({
        id: message.id,
        teamId,
        filing,
        updatedAt: now,
      }),
    { discard: true },
  );
  yield* detachFromSources({ messages: movingMessages, now }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(movingMessages)),
  );
  yield* Effect.forEach(
    moving,
    (group) =>
      Effect.forEach(groupMessages(group), (message) => {
        const detached = message.id === group.root.id && group.detach;

        return tx.mutate.teamMessageBoardPostComment.update({
          id: message.id,
          postId: toPostId,
          teamId,
          filing,
          repliesToId: detached ? null : message.repliesToId,
          replyToMessageId: detached ? message.repliesToId : message.replyToMessageId,
          updatedAt: now,
        });
      }),
    { discard: true },
  );
  yield* Option.match(Option.fromNullable(toPostId), {
    onNone: () => Effect.void,
    onSome: (postId) =>
      attachToTarget({ teamId, toPostId: postId, groups: moving, now }).pipe(
        Effect.when(() => Array.isNonEmptyReadonlyArray(moving)),
      ),
  });
  yield* repointServerRows({ messageIds: movingIds, toPostId });
  yield* recountSourceConversations({ moved: movingMessages, now });

  const movedIds = Array.map([...stayingMessages, ...movingMessages], ({ id }) => id);
  const refiled = Array.filterMap(movingMessages, (message) =>
    Option.liftPredicate(
      { messageId: message.id, fromPostId: message.postId ?? null, toPostId },
      ({ fromPostId }) => fromPostId !== toPostId,
    ),
  );

  yield* logPlacements(
    placementLogEntries({ teamId, log, chosen: toPostId, filing, movedIds, skipped }),
  );

  return { movedIds, fromPostIds, toPostId, skipped, refiled } satisfies PlacementResult;
});
