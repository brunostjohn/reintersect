import type { Row } from "@reintersect/database/zero";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Order, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockCirclePost, lockSystemCircle } from "#mutations/circleChat/access";
import { insertProactiveNote } from "#mutations/circleChat/proactive";
import { OpenSharedConversationArgsSchema } from "#mutations/circleChat/schemas";
import { createChatConversation } from "#mutations/circleChat/surface";

export class SharedConversationOtherWorkspaceError extends Schema.TaggedError<SharedConversationOtherWorkspaceError>()(
  "SharedConversationOtherWorkspaceError",
  { teamId: Schema.String },
) {}

export class SharedConversationPrivateCircleError extends Schema.TaggedError<SharedConversationPrivateCircleError>()(
  "SharedConversationPrivateCircleError",
  { teamId: Schema.String },
) {}

export class SharedConversationExternalCircleError extends Schema.TaggedError<SharedConversationExternalCircleError>()(
  "SharedConversationExternalCircleError",
  { teamId: Schema.String },
) {}

export class SharedConversationNotChatError extends Schema.TaggedError<SharedConversationNotChatError>()(
  "SharedConversationNotChatError",
  { teamId: Schema.String },
) {}

const SHARED_ROW_ID_PREFIX_LENGTH = 20;

const sharedRowId = (plannedPostId: string, suffix: string) =>
  `${plannedPostId.slice(0, SHARED_ROW_ID_PREFIX_LENGTH)}${suffix}`;

export const sharedConversationIds = (plannedPostId: string) => ({
  openerMessageId: sharedRowId(plannedPostId, "open"),
  openerProactiveId: sharedRowId(plannedPostId, "opnp"),
  pointerMessageIds: {
    home: sharedRowId(plannedPostId, "ptrh"),
    other: sharedRowId(plannedPostId, "ptro"),
  },
  pointerProactiveIds: {
    home: sharedRowId(plannedPostId, "prph"),
    other: sharedRowId(plannedPostId, "prpo"),
  },
});

interface AssertShareableCircleOptions {
  readonly team: Pick<
    Row<typeof builder.team>,
    "id" | "orgId" | "visibility" | "external" | "kind"
  >;
  readonly organizationId: string;
}

const assertShareableCircle = Effect.fn("circleChat.assertShareableCircle.client")(function* ({
  team,
  organizationId,
}: AssertShareableCircleOptions) {
  const tx = yield* TransactionService;

  if (team.orgId !== organizationId) {
    return yield* new SharedConversationOtherWorkspaceError({ teamId: team.id });
  }
  if (team.visibility !== "public") {
    return yield* new SharedConversationPrivateCircleError({ teamId: team.id });
  }

  const connectPeer = yield* tx.run(builder.teamConnectionPeer.where("teamId", "=", team.id).one());

  if (team.external || connectPeer !== undefined) {
    return yield* new SharedConversationExternalCircleError({ teamId: team.id });
  }
  if (team.kind !== "chat") {
    return yield* new SharedConversationNotChatError({ teamId: team.id });
  }
});

export const circleChatOverlapMutators = {
  openSharedConversation: defineEffectMutator(
    OpenSharedConversationArgsSchema,
    Effect.fn("circleChat.openSharedConversation")(function* ({
      args: {
        organizationId,
        homeTeamId,
        homePostId,
        otherTeamId,
        otherPostId,
        plannedPostId,
        title,
        opener,
        mentionedMemberIds,
        turnId,
        detectionId,
        pointerHome,
        pointerOther,
      },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const ids = sharedConversationIds(plannedPostId);
      const opened = {
        postId: plannedPostId,
        openerMessageId: ids.openerMessageId,
        pointerMessageIds: ids.pointerMessageIds,
      };

      yield* Effect.annotateCurrentSpan({ detectionId, turnId, plannedPostId });

      const teams = yield* Effect.forEach(
        Array.sort(Array.dedupe([homeTeamId, otherTeamId]), Order.string),
        lockSystemCircle,
      );

      yield* Effect.forEach(teams, (team) => assertShareableCircle({ team, organizationId }), {
        discard: true,
      });

      const existing = yield* tx.run(
        builder.teamMessageBoardPost.where("id", "=", plannedPostId).one(),
      );

      yield* Effect.annotateCurrentSpan({ sharedConversationExisted: existing !== undefined });
      if (existing !== undefined) return opened;

      yield* Effect.forEach(
        Array.sort(
          [
            { teamId: homeTeamId, postId: homePostId },
            { teamId: otherTeamId, postId: otherPostId },
          ],
          Order.struct({ postId: Order.string }),
        ),
        ({ teamId, postId }) => lockCirclePost(teamId, postId),
        { discard: true },
      );
      yield* createChatConversation({
        postId: plannedPostId,
        teamId: homeTeamId,
        titleText: title,
        titleSource: "machine",
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: now,
        participantMemberIds: [],
        engaged: false,
      });
      yield* insertProactiveNote({
        teamId: homeTeamId,
        proactiveId: ids.openerProactiveId,
        messageId: ids.openerMessageId,
        entryId: deterministicUlid(now, ids.openerMessageId),
        createdAt: now,
        content: opener,
        kind: "overlap",
        postId: plannedPostId,
        relatedPostId: otherPostId,
        citations: [],
        turnId,
        mentionedMemberIds,
      });
      yield* insertProactiveNote({
        teamId: homeTeamId,
        proactiveId: ids.pointerProactiveIds.home,
        messageId: ids.pointerMessageIds.home,
        entryId: deterministicUlid(now, ids.pointerMessageIds.home),
        createdAt: now,
        content: pointerHome,
        kind: "overlap",
        postId: homePostId,
        relatedPostId: plannedPostId,
        citations: [],
        turnId,
        mentionedMemberIds: [],
      });
      yield* insertProactiveNote({
        teamId: otherTeamId,
        proactiveId: ids.pointerProactiveIds.other,
        messageId: ids.pointerMessageIds.other,
        entryId: deterministicUlid(now, ids.pointerMessageIds.other),
        createdAt: now,
        content: pointerOther,
        kind: "overlap",
        postId: otherPostId,
        relatedPostId: plannedPostId,
        citations: [],
        turnId,
        mentionedMemberIds: [],
      });

      return opened;
    }),
  ),
};
