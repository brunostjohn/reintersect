import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, DM_PLANNED_CALL_JOIN_WINDOW_MS } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { hasName, isMemberFull } from "#helpers/index";
import { resolveRowRequests } from "#mutations/activityActs";
import { lockConversationPair } from "#mutations/locking";
import { insertDmCallMessage } from "#mutations/message.call";
import { inDmCallPair, sortedCallPair } from "#queries/calls";

export const StartDmCallArgsSchema = Schema.Struct({
  callId: Cuid2Schema,
  partnerMemberId: Schema.String,
  callerParticipantId: Cuid2Schema,
  partnerParticipantId: Cuid2Schema,
  messageId: Cuid2Schema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
});

export const DeclineDmCallArgsSchema = Schema.Struct({ callId: Schema.String });

interface DmCallPairOptions {
  readonly partnerMemberId: string;
  readonly ctx: SessionCtx;
}

const assertDmPartnerReachable = Effect.fn("call.dm.assertPartnerReachable")(function* ({
  partnerMemberId,
  ctx,
}: DmCallPairOptions) {
  const tx = yield* TransactionService;

  if (partnerMemberId === ctx.memberId)
    return yield* new InvalidArgumentException({
      message: "A call needs someone else on the other end",
      argumentName: "partnerMemberId",
    });

  yield* tx.run(isMemberFull(ctx)(builder.member).one()).pipe(Effect.andThen(Option.fromNullable));

  const partner = yield* tx
    .run(
      builder.member
        .where("id", "=", partnerMemberId)
        .where("organizationId", "=", ctx.orgId)
        .whereExists("user", hasName)
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  if (partner.deactivated)
    return yield* new NotAllowedException({ message: "You can't call this member" });
});

const openPairCall = Effect.fn("call.dm.openPairCall")(function* ({
  partnerMemberId,
  ctx,
}: DmCallPairOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const pair = sortedCallPair(ctx.memberId, partnerMemberId);

  return yield* tx
    .run(
      builder.call
        .where("organizationId", "=", ctx.orgId)
        .where("dmMemberAId", "=", pair.dmMemberAId)
        .where("dmMemberBId", "=", pair.dmMemberBId)
        .where("status", "IN", ["scheduled", "live"])
        .where(({ or, cmp }) =>
          or(
            cmp("status", "=", "live"),
            cmp("scheduledFor", "IS", null),
            cmp("scheduledFor", "<=", now + DM_PLANNED_CALL_JOIN_WINDOW_MS),
          ),
        )
        .orderBy("createdAt", "desc")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
});

interface FindIncomingDmCallOptions {
  readonly callId: string;
  readonly ctx: SessionCtx;
}

export const findPairCall = Effect.fn("call.dm.findPairCall")(function* ({
  callId,
  ctx,
}: FindIncomingDmCallOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(inDmCallPair(ctx)(builder.call.where("id", "=", callId)).one())
    .pipe(Effect.map(Option.fromNullable));
});

const findLockedIncomingDmCall = Effect.fn("call.dm.findLockedIncoming")(function* ({
  callId,
  ctx,
}: FindIncomingDmCallOptions) {
  const tx = yield* TransactionService;

  const incoming = () =>
    tx
      .run(
        builder.call
          .where("id", "=", callId)
          .where("organizationId", "=", ctx.orgId)
          .where("createdById", "!=", ctx.memberId)
          .where(({ or, cmp }) =>
            or(cmp("dmMemberAId", "=", ctx.memberId), cmp("dmMemberBId", "=", ctx.memberId)),
          )
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));

  yield* incoming();
  yield* tx.mutate.call.update({ id: callId });

  return yield* incoming();
});

export const callDmClientMutators = {
  startDm: defineEffectMutator(
    StartDmCallArgsSchema,
    Effect.fn("call.startDm.client")(function* ({
      args: {
        callId,
        partnerMemberId,
        callerParticipantId,
        partnerParticipantId,
        messageId,
        conversationId,
        reverseConversationId,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* assertDmPartnerReachable({ partnerMemberId, ctx });
      yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId: partnerMemberId });

      const ongoing = yield* openPairCall({ partnerMemberId, ctx });

      if (Option.isSome(ongoing)) return { callId: ongoing.value.id, started: false };

      yield* tx.mutate.call.insert({
        id: callId,
        organizationId: ctx.orgId,
        teamId: null,
        postId: null,
        ...sortedCallPair(ctx.memberId, partnerMemberId),
        ringOutcome: null,
        createdById: ctx.memberId,
        status: "scheduled",
        origin: "call",
        scheduledFor: null,
        durationMinutes: null,
        timeZone: null,
        title: null,
        note: null,
        shareToken: callId,
        roomName: `call_${callId}`,
        presentCount: 0,
        presentMemberCount: 0,
        transcriptVersion: 0,
        speakerRevision: 0,
        processingStatus: "pending",
        processingAttempt: 0,
        degraded: false,
        scheduleSequence: 0,
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.callParticipant.insert({
        id: callerParticipantId,
        callId,
        kind: "member",
        identity: `member:${ctx.memberId}`,
        memberId: ctx.memberId,
        present: false,
        roomDevice: false,
        enrollsVoice: false,
        joinCount: 0,
        createdAt: now,
      });
      yield* tx.mutate.callParticipant.insert({
        id: partnerParticipantId,
        callId,
        kind: "member",
        identity: `member:${partnerMemberId}`,
        memberId: partnerMemberId,
        invitedAt: now,
        present: false,
        roomDevice: false,
        enrollsVoice: false,
        joinCount: 0,
        createdAt: now,
      });
      yield* resolveRowRequests({
        memberId: ctx.memberId,
        subject: { kind: "dm", id: partnerMemberId },
        owns: ({ identity }) => identity.startsWith("call:") && identity.endsWith(":callBack"),
      });
      yield* insertDmCallMessage.effect({
        args: {
          id: messageId,
          callId,
          fromMemberId: ctx.memberId,
          toMemberId: partnerMemberId,
          phase: "started",
          conversationId,
          reverseConversationId,
        },
        ctx,
      });

      return { callId, started: true };
    }),
  ),
  declineDm: defineEffectMutator(
    DeclineDmCallArgsSchema,
    Effect.fn("call.declineDm.client")(function* ({ args: { callId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const call = yield* findLockedIncomingDmCall({ callId, ctx });
      const ringing =
        call.ringOutcome === null && (call.status === "scheduled" || call.status === "live");

      if (!ringing) return { declined: false };

      yield* tx.mutate.call.update({ id: callId, ringOutcome: "declined", updatedAt: now });

      return { declined: true };
    }),
  ),
};
