import type { JSONContent } from "@tiptap/core";
import type { SessionCtx } from "#helpers/index";
import type { DmMovePreview } from "./systemData.ts";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { isActive, isActiveTeamMember, isMemberFull, withConnectionPeers } from "#helpers/index";
import { resolveMemberRequest } from "#mutations/activityActs";
import { lockWritableCircle } from "#mutations/circleChat/access";
import { lockConversationPair } from "#mutations/locking";
import { directMessagesBetween } from "#mutations/message.utils";
import { type MovedMessageSource, writeMovedConversation } from "./moveWrite.ts";
import { dmPairOf, EMPTY_DM_DOCUMENT, insertDmRow } from "./rows.ts";
import {
  DM_MOVE_MESSAGES_MAX,
  DM_MOVE_PREVIEW_TEXT_MAX,
  DM_MOVE_TITLE_MAX_LENGTH,
} from "./systemData.ts";

export const RequestMoveArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  partnerMemberId: Schema.String,
  teamId: Schema.String,
  messageIds: Schema.Array(Schema.String).pipe(
    Schema.minItems(1),
    Schema.maxItems(DM_MOVE_MESSAGES_MAX),
  ),
  title: Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(DM_MOVE_TITLE_MAX_LENGTH)),
  systemMessageId: Cuid2Schema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
  createdAt: Schema.Int,
});

export const ResolveMoveArgsSchema = Schema.Struct({
  id: Schema.String,
  approve: Schema.Boolean,
  postId: Cuid2Schema,
  linkMessageId: Cuid2Schema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
  decidedAt: Schema.Int,
});

export const DismissDmAgreedArgsSchema = Schema.Struct({
  partnerMemberId: Schema.String,
  dismissedAt: Schema.Int,
});

export const SHARED_CIRCLE_REQUIRED = "Pick a circle you're both in";

interface PairMessagesOptions {
  readonly memberId: string;
  readonly partnerId: string;
  readonly messageIds: ReadonlyArray<string>;
}

const pairMessages = Effect.fn("dm.pairMessages")(function* ({
  memberId,
  partnerId,
  messageIds,
}: PairMessagesOptions) {
  const tx = yield* TransactionService;

  return yield* tx.run(
    directMessagesBetween({ memberId, partnerId })
      .where("id", "IN", [...Array.dedupe(messageIds)])
      .where("kind", "=", "message")
      .where("uploadStaged", "=", false)
      .orderBy("createdAt", "asc")
      .orderBy("id", "asc"),
  );
});

const activePartner = Effect.fn("dm.activePartner")(function* (
  ctx: SessionCtx,
  partnerMemberId: string,
) {
  const tx = yield* TransactionService;

  if (partnerMemberId === ctx.memberId) {
    return yield* new NotAllowedException({ message: "Moving needs another person to approve" });
  }

  return yield* tx
    .run(
      isActive(
        builder.member.where("id", "=", partnerMemberId).where("organizationId", "=", ctx.orgId),
      ).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
});

interface ChatCircleOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

const writableChatCircle = Effect.fn("dm.writableChatCircle")(function* ({
  teamId,
  ctx,
}: ChatCircleOptions) {
  const team = yield* lockWritableCircle({ teamId, ctx, access: "member" });

  if (team.kind !== "chat") {
    return yield* new InvalidArgumentException({
      message: "Messages can only move into a chat circle",
      argumentName: "teamId",
    });
  }

  return team;
});

interface SharedCircleOptions {
  readonly teamId: string;
  readonly memberIds: readonly [string, string];
  readonly argumentName: string;
}

const assertSharedCircle = Effect.fn("dm.assertSharedCircle")(function* ({
  teamId,
  memberIds,
  argumentName,
}: SharedCircleOptions) {
  const tx = yield* TransactionService;

  const memberships = yield* tx.run(
    isActiveTeamMember(
      builder.teamMember.where("teamId", "=", teamId).where("memberId", "IN", [...memberIds]),
    ),
  );

  if (memberships.length !== memberIds.length) {
    return yield* new InvalidArgumentException({ message: SHARED_CIRCLE_REQUIRED, argumentName });
  }
});

const previewText = (content: unknown) =>
  Array.join(
    Array.take(
      Array.fromIterable(plainTextFromContent(content as JSONContent)),
      DM_MOVE_PREVIEW_TEXT_MAX,
    ),
    "",
  );

const requesterCtx = Effect.fn("dm.requesterCtx")(function* (
  ctx: SessionCtx,
  requesterMemberId: string,
) {
  const tx = yield* TransactionService;

  const requester = yield* tx
    .run(
      isActive(
        builder.member.where("id", "=", requesterMemberId).where("organizationId", "=", ctx.orgId),
      ).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  return {
    memberId: requester.id,
    orgId: ctx.orgId,
    userId: requester.userId,
  } satisfies SessionCtx;
});

interface MoveIntoCircleOptions {
  readonly ctx: SessionCtx;
  readonly request: {
    readonly teamId: string;
    readonly title: string;
    readonly requesterMemberId: string;
  };
  readonly postId: string;
  readonly messages: Array.NonEmptyReadonlyArray<MovedMessageSource>;
  readonly movedAt: number;
}

const moveIntoCircle = Effect.fn("dm.moveIntoCircle")(function* ({
  ctx,
  request,
  postId,
  messages,
  movedAt,
}: MoveIntoCircleOptions) {
  const tx = yield* TransactionService;

  if (tx.location !== "server") return [];

  yield* assertSharedCircle({
    teamId: request.teamId,
    memberIds: [request.requesterMemberId, ctx.memberId],
    argumentName: "id",
  });

  const team = yield* writableChatCircle({
    teamId: request.teamId,
    ctx: yield* requesterCtx(ctx, request.requesterMemberId),
  });
  const peers = yield* tx.run(withConnectionPeers(builder.team.where("id", "=", team.id)).one());

  if (peers === undefined || !isChatCapableCircle(peers)) {
    return yield* new InvalidArgumentException({
      message: "Messages can't move into a circle connected to a Discord forum or media channel",
      argumentName: "id",
    });
  }

  return yield* writeMovedConversation({
    team,
    postId,
    title: request.title,
    requesterMemberId: request.requesterMemberId,
    moverMemberIds: [request.requesterMemberId, ctx.memberId],
    messages,
    movedAt,
  });
});

export const dmClientMutators = {
  requestMove: defineEffectMutator(
    RequestMoveArgsSchema,
    Effect.fn("dm.requestMove.client")(function* ({
      args: {
        id,
        partnerMemberId,
        teamId,
        messageIds,
        title,
        systemMessageId,
        conversationId,
        reverseConversationId,
        createdAt,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(isMemberFull(ctx)(builder.member).one())
        .pipe(Effect.andThen(Option.fromNullable));
      yield* activePartner(ctx, partnerMemberId);
      yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId: partnerMemberId });

      const messages = yield* pairMessages({
        memberId: ctx.memberId,
        partnerId: partnerMemberId,
        messageIds,
      });

      if (messages.length !== Array.dedupe(messageIds).length) {
        return yield* new InvalidArgumentException({
          message: "Pick messages from this conversation",
          argumentName: "messageIds",
        });
      }

      yield* assertSharedCircle({
        teamId,
        memberIds: [ctx.memberId, partnerMemberId],
        argumentName: "teamId",
      });

      const team = yield* writableChatCircle({ teamId, ctx });
      const preview: DmMovePreview = Array.map(messages, (message) => ({
        messageId: message.id,
        authorMemberId: message.fromMemberId,
        createdAt: message.createdAt,
        text: previewText(message.content),
      }));

      yield* tx.mutate.dmMoveRequest.insert({
        id,
        organizationId: ctx.orgId,
        requesterMemberId: ctx.memberId,
        partnerMemberId,
        teamId: team.id,
        messageIds: Array.map(messages, ({ id: messageId }) => messageId),
        title,
        preview,
        status: "pending",
        decidedAt: null,
        postId: null,
        linkMessageId: null,
        createdAt,
        updatedAt: createdAt,
      });
      yield* insertDmRow({
        id: systemMessageId,
        kind: "system",
        systemData: {
          type: "moveRequest",
          moveRequestId: id,
          teamId: team.id,
          messageCount: messages.length,
        },
        content: EMPTY_DM_DOCUMENT,
        fromMemberId: ctx.memberId,
        toMemberId: partnerMemberId,
        replyToMessageId: null,
        requestedAt: createdAt,
        conversationId,
        reverseConversationId,
      });

      return { teamId: team.id, messageCount: messages.length };
    }),
  ),
  resolveMove: defineEffectMutator(
    ResolveMoveArgsSchema,
    Effect.fn("dm.resolveMove.client")(function* ({
      args: {
        id,
        approve,
        postId,
        linkMessageId,
        conversationId,
        reverseConversationId,
        decidedAt,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(isMemberFull(ctx)(builder.member).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const request = yield* tx
        .run(
          builder.dmMoveRequest
            .where("id", "=", id)
            .where("partnerMemberId", "=", ctx.memberId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* lockConversationPair({
        fromMemberId: request.requesterMemberId,
        toMemberId: ctx.memberId,
      });

      if (request.status !== "pending") {
        return yield* new InvalidArgumentException({
          message: "That move was already answered",
          argumentName: "id",
        });
      }

      yield* resolveMemberRequest({
        actorId: ctx.memberId,
        memberId: ctx.memberId,
        subject: { kind: "moveRequest", id },
        requestIdentity: `move:${id}`,
        settledBy: "requestResolved",
      });

      if (!approve) {
        yield* tx.mutate.dmMoveRequest.update({
          id,
          status: "declined",
          decidedAt,
          updatedAt: decidedAt,
        });

        return { approved: false, request, messageCount: request.messageIds.length, moved: [] };
      }

      const messages = yield* pairMessages({
        memberId: ctx.memberId,
        partnerId: request.requesterMemberId,
        messageIds: request.messageIds,
      });

      if (!Array.isNonEmptyReadonlyArray(messages)) {
        return yield* new InvalidArgumentException({
          message: "Those messages were deleted",
          argumentName: "id",
        });
      }

      yield* tx.mutate.dmMoveRequest.update({
        id,
        status: "approved",
        decidedAt,
        postId,
        linkMessageId,
        updatedAt: decidedAt,
      });
      yield* insertDmRow({
        id: linkMessageId,
        kind: "moveLink",
        systemData: {
          type: "moveLink",
          moveRequestId: id,
          teamId: request.teamId,
          postId,
          messageCount: messages.length,
        },
        content: EMPTY_DM_DOCUMENT,
        fromMemberId: ctx.memberId,
        toMemberId: request.requesterMemberId,
        replyToMessageId: null,
        requestedAt: decidedAt,
        conversationId,
        reverseConversationId,
      });

      const moved = yield* moveIntoCircle({ ctx, request, postId, messages, movedAt: decidedAt });

      return { approved: true, request, messageCount: messages.length, moved };
    }),
  ),
  dismissAgreed: defineEffectMutator(
    DismissDmAgreedArgsSchema,
    Effect.fn("dm.dismissAgreed.client")(function* ({
      args: { partnerMemberId, dismissedAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(isMemberFull(ctx)(builder.member).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const pair = dmPairOf(ctx.memberId, partnerMemberId);
      const state = yield* tx
        .run(
          builder.dmPairState
            .where("memberAId", "=", pair.memberAId)
            .where("memberBId", "=", pair.memberBId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.dmPairState.update({
        id: state.id,
        agreedClearedAt: dismissedAt,
        updatedAt: dismissedAt,
      });
    }),
  ),
};
