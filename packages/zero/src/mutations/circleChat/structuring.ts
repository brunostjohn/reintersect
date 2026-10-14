import type { NewConversation } from "#mutations/circleChat/schemas";
import type { PlacementLogContext } from "#mutations/circleChat/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException } from "#effect/errors";
import { selectPlacementGroups } from "#mutations/circleChat/groups";
import { placeMessages, placementLogEntries } from "#mutations/circleChat/placement";
import { isSmallTalkTarget, newConversationKey } from "#mutations/circleChat/schemas";
import { logPlacements } from "#mutations/circleChat/serverHooks";
import { createChatConversation } from "#mutations/circleChat/surface";

interface CreateMachineConversationOptions {
  readonly teamId: string;
  readonly key: string;
  readonly newConversations: ReadonlyArray<NewConversation>;
  readonly createdAt: number;
}

export const createMachineConversation = Effect.fn("circleChat.createMachineConversation")(
  function* ({ teamId, key, newConversations, createdAt }: CreateMachineConversationOptions) {
    const definition = yield* Array.findFirst(
      newConversations,
      (conversation) => conversation.key === key,
    ).pipe(
      Option.match({
        onNone: () =>
          Effect.fail(
            new InvalidArgumentException({
              message: "Every new conversation needs a definition",
              argumentName: "newConversations",
            }),
          ),
        onSome: Effect.succeed,
      }),
    );

    yield* createChatConversation({
      postId: definition.postId,
      teamId,
      titleText: definition.titleText,
      titleSource: "machine",
      authorId: CIRCLE_AGENT_ACTOR_ID,
      createdAt,
      participantMemberIds: [],
    });

    return definition.postId;
  },
);

interface PlaceTargetOptions {
  readonly teamId: string;
  readonly target: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly newConversations: ReadonlyArray<NewConversation>;
  readonly liveTargets: HashSet.HashSet<string>;
  readonly log: PlacementLogContext;
}

export const placeTarget = Effect.fn("circleChat.applyStructuring.placeTarget")(function* ({
  teamId,
  target,
  messageIds,
  newConversations,
  liveTargets,
  log,
}: PlaceTargetOptions) {
  const key = newConversationKey(target);
  const existingTarget = !isSmallTalkTarget(target) && key === undefined;

  if (existingTarget && !HashSet.has(liveTargets, target)) {
    yield* logPlacements(
      Array.map(messageIds, (messageId) => ({
        ...log,
        teamId,
        messageId,
        chosen: target,
        filing: "machine" as const,
        outcome: "stale" as const,
      })),
    );

    return { movedIds: [], fromPostIds: [], toPostId: null, skipped: [], staleIds: messageIds };
  }

  if (isSmallTalkTarget(target) || key === undefined) {
    const placed = yield* placeMessages({
      teamId,
      messageIds,
      toPostId: isSmallTalkTarget(target) ? null : target,
      filing: "machine",
      log,
    });

    return { ...placed, staleIds: [] };
  }

  const { groups, skipped } = yield* selectPlacementGroups({
    teamId,
    messageIds,
    toPostId: null,
    filing: "machine",
  });

  if (!Array.isNonEmptyReadonlyArray(groups)) {
    yield* logPlacements(
      placementLogEntries({ teamId, log, chosen: null, filing: "machine", movedIds: [], skipped }),
    );

    return { movedIds: [], fromPostIds: [], toPostId: null, skipped, staleIds: [] };
  }

  const postId = yield* createMachineConversation({
    teamId,
    key,
    newConversations,
    createdAt: Array.min(
      Array.map(groups, ({ root }) => root.createdAt),
      Order.number,
    ),
  });

  const placed = yield* placeMessages({
    teamId,
    messageIds,
    toPostId: postId,
    filing: "machine",
    log,
  });

  return { ...placed, staleIds: [] };
});

export const liveConversationIds = Effect.fn("circleChat.liveConversationIds")(function* (
  teamId: string,
  targets: ReadonlyArray<string>,
) {
  const tx = yield* TransactionService;

  const live = yield* tx.run(
    builder.teamMessageBoardPost
      .where("teamId", "=", teamId)
      .where(
        "id",
        "IN",
        Array.filter(
          targets,
          (target) => !isSmallTalkTarget(target) && newConversationKey(target) === undefined,
        ),
      )
      .where("mergedIntoPostId", "IS", null),
  );

  return HashSet.fromIterable(Array.map(live, ({ id }) => id));
});
