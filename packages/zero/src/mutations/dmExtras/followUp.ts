import type { ActivitySubjectRef } from "@reintersect/effect/schema";
import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { isFutureWithin, TimeInputSourceSchema } from "@reintersect/effect/schema";
import { Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { hasActiveTeamMemberBySession, isActive, isMemberFull } from "#helpers/index";
import { resolveMemberRequest } from "#mutations/activityActs";

export const FOLLOW_UP_MAX_HORIZON = Duration.days(365);

export const FollowUpKindSchema = Schema.Literal("noReplyBy", "remindMe");

export type FollowUpKind = typeof FollowUpKindSchema.Type;

export const FollowUpMessageKindSchema = Schema.Literal("dm", "circleChat");

export type FollowUpMessageKind = typeof FollowUpMessageKindSchema.Type;

export const SetFollowUpArgsSchema = Schema.Struct({
  messageKind: FollowUpMessageKindSchema,
  messageId: Schema.String,
  kind: FollowUpKindSchema,
  dueAt: Schema.Int,
  setAt: Schema.Int,
  source: Schema.optional(TimeInputSourceSchema),
});

export const CancelFollowUpArgsSchema = Schema.Struct({ id: Schema.String });

export const followUpId = (memberId: string, messageId: string) => `fu_${memberId}_${messageId}`;

export interface FollowUpSubjectSource {
  readonly partnerMemberId: string | null;
  readonly chatMessageId: string | null;
  readonly postId: string | null;
}

export const followUpSubject = ({
  partnerMemberId,
  chatMessageId,
  postId,
}: FollowUpSubjectSource) =>
  Option.match(Option.fromNullable(partnerMemberId), {
    onSome: (partnerId): Option.Option<ActivitySubjectRef> =>
      Option.some({ kind: "dm", id: partnerId }),
    onNone: () =>
      Option.orElse(
        Option.map(
          Option.fromNullable(postId),
          (id): ActivitySubjectRef => ({
            kind: "conversation",
            id,
          }),
        ),
        () =>
          Option.map(
            Option.fromNullable(chatMessageId),
            (id): ActivitySubjectRef => ({
              kind: "chatMessage",
              id,
            }),
          ),
      ),
  });

interface FollowUpTarget {
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly partnerMemberId: string | null;
  readonly teamId: string | null;
  readonly authorId: string;
}

const dmTarget = Effect.fn("followUp.dmTarget")(function* (ctx: SessionCtx, messageId: string) {
  const tx = yield* TransactionService;

  const message = yield* tx
    .run(
      builder.memberChatMessage
        .where("id", "=", messageId)
        .where("kind", "=", "message")
        .where(({ or, cmp }) =>
          or(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", ctx.memberId)),
        )
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const partnerMemberId =
    message.fromMemberId === ctx.memberId ? message.toMemberId : message.fromMemberId;

  yield* tx
    .run(
      isActive(
        builder.member.where("id", "=", partnerMemberId).where("organizationId", "=", ctx.orgId),
      ).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  return {
    dmMessageId: message.id,
    chatMessageId: null,
    partnerMemberId: partnerMemberId === ctx.memberId ? null : partnerMemberId,
    teamId: null,
    authorId: message.fromMemberId,
  } satisfies FollowUpTarget;
});

const circleChatTarget = Effect.fn("followUp.circleChatTarget")(function* (
  ctx: SessionCtx,
  messageId: string,
) {
  const tx = yield* TransactionService;

  const message = yield* tx
    .run(
      builder.teamMessageBoardPostComment
        .where("id", "=", messageId)
        .whereExists("team", hasActiveTeamMemberBySession(ctx))
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  return {
    dmMessageId: null,
    chatMessageId: message.id,
    partnerMemberId: null,
    teamId: message.teamId,
    authorId: message.authorId,
  } satisfies FollowUpTarget;
});

interface DueWindow {
  readonly dueAt: number;
  readonly setAt: number;
}

const assertDueAt = Effect.fn("followUp.assertDueAt")(function* ({ dueAt, setAt }: DueWindow) {
  if (isFutureWithin({ until: dueAt, now: setAt, max: FOLLOW_UP_MAX_HORIZON })) return;

  return yield* new InvalidArgumentException({
    message: "A follow-up needs a time in the next year",
    argumentName: "dueAt",
  });
});

export const followUpClientMutators = {
  set: defineEffectMutator(
    SetFollowUpArgsSchema,
    Effect.fn("followUp.set.client")(function* ({
      args: { messageKind, messageId, kind, dueAt, setAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(isMemberFull(ctx)(builder.member).one())
        .pipe(Effect.andThen(Option.fromNullable));
      yield* assertDueAt({ dueAt, setAt });

      const target = yield* Match.value(messageKind).pipe(
        Match.when("dm", () => dmTarget(ctx, messageId)),
        Match.when("circleChat", () => circleChatTarget(ctx, messageId)),
        Match.exhaustive,
      );

      if (kind === "noReplyBy" && target.authorId !== ctx.memberId) {
        return yield* new NotAllowedException({
          message: "You can only wait for a reply to a message you sent",
        });
      }

      if (kind === "noReplyBy" && messageKind === "dm" && target.partnerMemberId === null) {
        return yield* new NotAllowedException({
          message: "Notes to yourself never get a reply",
        });
      }

      const id = followUpId(ctx.memberId, messageId);
      const existing = yield* tx.run(builder.followUp.where("id", "=", id).one());

      yield* tx.mutate.followUp.upsert({
        id,
        organizationId: ctx.orgId,
        memberId: ctx.memberId,
        kind,
        dmMessageId: target.dmMessageId,
        chatMessageId: target.chatMessageId,
        partnerMemberId: target.partnerMemberId,
        teamId: target.teamId,
        dueAt,
        status: "pending",
        firedAt: null,
        closedAt: null,
        createdAt: existing?.createdAt ?? setAt,
        updatedAt: setAt,
      });

      return { id, kind, messageKind };
    }),
  ),
  cancel: defineEffectMutator(
    CancelFollowUpArgsSchema,
    Effect.fn("followUp.cancel.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;
      const followUp = yield* tx
        .run(
          builder.followUp
            .where("id", "=", id)
            .where("memberId", "=", ctx.memberId)
            .related("chatMessage")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (followUp.status !== "pending" && followUp.status !== "fired") return { changed: false };

      yield* tx.mutate.followUp.update({ id, status: "cancelled", closedAt: now, updatedAt: now });
      yield* Effect.transposeMapOption(
        followUpSubject({
          partnerMemberId: followUp.partnerMemberId,
          chatMessageId: followUp.chatMessageId,
          postId: followUp.chatMessage?.postId ?? null,
        }),
        (subject) =>
          resolveMemberRequest({
            actorId: ctx.memberId,
            memberId: ctx.memberId,
            subject,
            requestIdentity: `followUp:${id}`,
            settledBy: "requestCancelled",
          }),
      ).pipe(Effect.when(() => followUp.status === "fired"));

      return { changed: true };
    }),
  ),
};
