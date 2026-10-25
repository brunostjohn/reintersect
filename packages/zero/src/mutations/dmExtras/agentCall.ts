import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { CallTitleSchema } from "#mutations/calls";
import { lockConversationPair } from "#mutations/locking";
import { TimeZoneSchema } from "#mutations/member";
import { insertDmCallMessage } from "#mutations/message.call";
import { sortedCallPair } from "#queries/calls";

export const ScheduleDmCallArgsSchema = Schema.Struct({
  callId: Cuid2Schema,
  partnerMemberId: Schema.String,
  callerParticipantId: Cuid2Schema,
  partnerParticipantId: Cuid2Schema,
  messageId: Cuid2Schema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
  shareToken: Schema.NonEmptyTrimmedString,
  scheduledFor: Schema.Int,
  durationMinutes: Schema.Int.pipe(Schema.between(1, 1440)),
  timeZone: TimeZoneSchema,
  title: Schema.optional(CallTitleSchema.pipe(Schema.nonEmptyString())),
});

export const scheduleDmCall = defineEffectMutator(
  ScheduleDmCallArgsSchema,
  Effect.fn("dmExtras.scheduleDmCall")(function* ({
    args: {
      callId,
      partnerMemberId,
      callerParticipantId,
      partnerParticipantId,
      messageId,
      conversationId,
      reverseConversationId,
      shareToken,
      scheduledFor,
      durationMinutes,
      timeZone,
      title,
    },
    ctx,
  }) {
    const tx = yield* TransactionService;
    const now = yield* Clock.currentTimeMillis;

    const existing = yield* tx.run(builder.call.where("id", "=", callId).one());

    if (existing !== undefined) return { created: false };

    if (partnerMemberId === ctx.memberId)
      return yield* new InvalidArgumentException({
        message: "A call needs someone else on the other end",
        argumentName: "partnerMemberId",
      });

    if (scheduledFor <= now)
      return yield* new InvalidArgumentException({
        message: "A scheduled call must start in the future",
        argumentName: "scheduledFor",
      });

    yield* tx
      .run(
        builder.member
          .where("id", "=", partnerMemberId)
          .where("organizationId", "=", ctx.orgId)
          .where("deactivated", "=", false)
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
    yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId: partnerMemberId });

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
      scheduledFor,
      durationMinutes,
      timeZone,
      title: title ?? null,
      note: null,
      shareToken,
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
    yield* insertDmCallMessage.effect({
      args: {
        id: messageId,
        callId,
        fromMemberId: ctx.memberId,
        toMemberId: partnerMemberId,
        phase: "scheduled",
        conversationId,
        reverseConversationId,
      },
      ctx,
    });

    return { created: true };
  }),
);
