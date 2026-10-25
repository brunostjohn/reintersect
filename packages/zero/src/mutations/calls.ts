import type { Row } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { buildSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Predicate, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import {
  isActiveTeamMember,
  isActiveTeamMemberBySession,
  isTeamAdminOrOwner,
} from "#helpers/index";
import { advancesActivity } from "#mutations/activity";
import { findPairCall } from "#mutations/calls.dm";
import { advanceTeamHead } from "#mutations/circleState";
import {
  assertCircleWritable,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
} from "#mutations/lockedEntities";
import { TimeZoneSchema } from "#mutations/member";
import { adjustPostCounts } from "#mutations/turnState";

export const CALL_NOTE_MAX_LENGTH = 500;
export const CALL_TITLE_MAX_LENGTH = 120;
export const CALL_INVITEES_MAX = 50;

export const CallTitleSchema = Schema.Trim.pipe(Schema.maxLength(CALL_TITLE_MAX_LENGTH));

export const CallRsvpSchema = Schema.Literal("going", "maybe", "declined");

export const CallOriginSchema = Schema.Literal("call", "room");

const CallInviteEmailSchema = Schema.compose(Schema.Trim, Schema.Lowercase).pipe(
  Schema.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
  Schema.maxLength(254),
);

const CallInviteeSchema = Schema.Struct({
  participantId: Cuid2Schema,
  memberId: Schema.String,
});

export const CreateCallArgsSchema = Schema.Struct({
  callId: Cuid2Schema,
  postId: Schema.String,
  teamId: Schema.String,
  mode: Schema.Literal("instant", "scheduled"),
  scheduledFor: Schema.NullOr(Schema.Int),
  durationMinutes: Schema.optional(Schema.Int.pipe(Schema.between(1, 1440))),
  timeZone: Schema.optional(TimeZoneSchema),
  title: Schema.optional(CallTitleSchema),
  note: Schema.optional(
    Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(CALL_NOTE_MAX_LENGTH)),
  ),
  invitees: Schema.Array(CallInviteeSchema).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
  inviteEmails: Schema.Array(CallInviteEmailSchema).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
  origin: Schema.optional(CallOriginSchema),
}).pipe(
  Schema.filter(
    ({ mode, origin }) => origin !== "room" || mode === "instant" || "a room meeting starts now",
  ),
  Schema.filter(({ mode, scheduledFor, invitees, inviteEmails }) => {
    if (mode === "scheduled") return scheduledFor !== null || "a scheduled call needs a start time";
    if (scheduledFor !== null) return "an instant call cannot have a start time";

    return (
      (invitees.length === 0 && inviteEmails.length === 0) ||
      "an instant call cannot carry invitations"
    );
  }),
  Schema.filter(
    ({ invitees, inviteEmails }) =>
      (Array.dedupe(Array.map(invitees, ({ memberId }) => memberId)).length === invitees.length &&
        Array.dedupe(Array.map(invitees, ({ participantId }) => participantId)).length ===
          invitees.length &&
        Array.dedupe(inviteEmails).length === inviteEmails.length) ||
      "invitations must be unique",
  ),
);

export const InviteToCallArgsSchema = Schema.Struct({
  callId: Schema.String,
  members: Schema.Array(CallInviteeSchema).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
  emails: Schema.Array(Schema.Struct({ inviteId: Cuid2Schema, email: CallInviteEmailSchema })).pipe(
    Schema.maxItems(CALL_INVITEES_MAX),
  ),
}).pipe(
  Schema.filter(
    ({ members, emails }) =>
      members.length + emails.length > 0 || "an invitation needs at least one person",
  ),
  Schema.filter(
    ({ members, emails }) =>
      (Array.dedupe(Array.map(members, ({ memberId }) => memberId)).length === members.length &&
        Array.dedupe(Array.map(members, ({ participantId }) => participantId)).length ===
          members.length &&
        Array.dedupe(Array.map(emails, ({ email }) => email)).length === emails.length &&
        Array.dedupe(Array.map(emails, ({ inviteId }) => inviteId)).length === emails.length) ||
      "invitations must be unique",
  ),
);

export const CancelCallArgsSchema = Schema.Struct({ callId: Schema.String });

export const RescheduleCallArgsSchema = Schema.Struct({
  callId: Schema.String,
  eventId: UlidSchema,
  scheduledFor: Schema.Int,
  durationMinutes: Schema.optional(Schema.Int.pipe(Schema.between(1, 1440))),
  timeZone: Schema.optional(TimeZoneSchema),
});

export const RenameCallArgsSchema = Schema.Struct({
  callId: Schema.String,
  title: CallTitleSchema,
});

export const RsvpCallArgsSchema = Schema.Struct({
  callId: Schema.String,
  response: CallRsvpSchema,
});

export const ShareCallRecapArgsSchema = Schema.Struct({
  callId: Schema.String,
  token: Cuid2Schema,
});

export const UnshareCallRecapArgsSchema = Schema.Struct({ callId: Schema.String });

export class CallNotScheduledError extends Schema.TaggedError<CallNotScheduledError>()(
  "CallNotScheduledError",
  { callId: Schema.String },
) {}

const titleOrNull = (title: string | undefined) =>
  title === undefined || title === "" ? null : title;

interface FindAccessibleCallOptions {
  readonly callId: string;
  readonly ctx: SessionCtx;
}

const findAccessibleCall = Effect.fn("call.findAccessible")(function* ({
  callId,
  ctx,
}: FindAccessibleCallOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.call
        .where("id", "=", callId)
        .whereExists("team", (team) =>
          team.whereExists("teamMembers", isActiveTeamMemberBySession(ctx)),
        )
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.andThen(({ teamId, postId, ...call }) =>
        Option.all({
          teamId: Option.fromNullable(teamId),
          postId: Option.fromNullable(postId),
        }).pipe(Option.map((scope) => ({ ...call, ...scope }))),
      ),
    );
});

interface ManagesCallOptions {
  readonly call: { readonly createdById: string; readonly teamId: string };
  readonly ctx: SessionCtx;
}

const managesCall = Effect.fn("call.manages")(function* ({ call, ctx }: ManagesCallOptions) {
  const tx = yield* TransactionService;

  if (call.createdById === ctx.memberId) return true;

  return yield* tx
    .run(isTeamAdminOrOwner(ctx)(builder.teamMember.where("teamId", "=", call.teamId)).one())
    .pipe(Effect.map(Predicate.isNotUndefined));
});

type PairCall = Row<typeof builder.call>;

const plannedPairCall = (call: PairCall) =>
  call.status === "scheduled" && call.scheduledFor !== null && call.startedAt === null
    ? Effect.succeed({ ...call, scheduledFor: call.scheduledFor })
    : Effect.fail(new CallNotScheduledError({ callId: call.id }));

interface ReschedulePairCallOptions {
  readonly call: PairCall;
  readonly move: Pick<
    typeof RescheduleCallArgsSchema.Type,
    "scheduledFor" | "durationMinutes" | "timeZone"
  >;
  readonly now: number;
}

const reschedulePairCall = Effect.fn("call.reschedule.pair")(function* ({
  call,
  move: { scheduledFor, durationMinutes, timeZone },
  now,
}: ReschedulePairCallOptions) {
  const tx = yield* TransactionService;

  const planned = yield* plannedPairCall(call);

  if (scheduledFor <= now)
    return yield* new InvalidArgumentException({
      message: "A scheduled call must start in the future",
      argumentName: "scheduledFor",
    });

  const nextDuration = durationMinutes ?? planned.durationMinutes;

  if (scheduledFor === planned.scheduledFor && nextDuration === planned.durationMinutes) return;

  const answered = yield* tx.run(
    builder.callParticipant.where("callId", "=", planned.id).where("rsvp", "IS NOT", null),
  );

  yield* tx.mutate.call.update({
    id: planned.id,
    scheduledFor,
    durationMinutes: nextDuration,
    timeZone: timeZone ?? planned.timeZone,
    scheduleSequence: planned.scheduleSequence + 1,
    updatedAt: now,
  });
  yield* Effect.forEach(
    answered,
    ({ id }) =>
      tx.mutate.callParticipant.update({ id, rsvp: null, rsvpAt: null, rsvpSource: null }),
    { discard: true },
  );
});

interface AnswerInvitationOptions {
  readonly callId: string;
  readonly response: typeof CallRsvpSchema.Type;
  readonly ctx: SessionCtx;
  readonly now: number;
}

const answerInvitation = Effect.fn("call.rsvp.answer")(function* ({
  callId,
  response,
  ctx,
  now,
}: AnswerInvitationOptions) {
  const tx = yield* TransactionService;

  const participant = yield* tx.run(
    builder.callParticipant
      .where("callId", "=", callId)
      .where("memberId", "=", ctx.memberId)
      .where("invitedAt", "IS NOT", null)
      .one(),
  );

  if (participant === undefined)
    return yield* new NotAllowedException({
      message: "Only invited members can answer this invitation",
    });

  yield* tx.mutate.callParticipant.update({
    id: participant.id,
    rsvp: response,
    rsvpAt: now,
    rsvpSource: "app",
  });
});

export const callClientMutators = {
  create: defineEffectMutator(
    CreateCallArgsSchema,
    Effect.fn("call.create.client")(function* ({
      args: {
        callId,
        postId,
        teamId,
        mode,
        scheduledFor,
        durationMinutes,
        timeZone,
        title,
        note,
        invitees,
        origin,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const post = yield* findLockedAccessiblePost({ postId, ctx });
      yield* Option.some(post).pipe(
        Option.filter(({ teamId: postTeamId }) => postTeamId === teamId),
      );
      yield* assertCircleWritable(teamId);

      if (mode === "instant") {
        const ongoing = yield* tx.run(
          builder.call
            .where("postId", "=", postId)
            .where(({ or, and, cmp }) =>
              or(
                cmp("status", "=", "live"),
                and(cmp("status", "=", "scheduled"), cmp("scheduledFor", "IS", null)),
              ),
            )
            .one(),
        );
        const liveMirror = yield* tx.run(
          builder.connectCallMirror.where("postId", "=", postId).where("status", "=", "live").one(),
        );

        if (ongoing !== undefined || liveMirror !== undefined) return;
      }

      if (mode === "scheduled" && (scheduledFor === null || scheduledFor <= now))
        return yield* new InvalidArgumentException({
          message: "A scheduled call must start in the future",
          argumentName: "scheduledFor",
        });

      const invitedTeamMembers = yield* tx.run(
        isActiveTeamMember(
          builder.teamMember.where("teamId", "=", teamId).where(
            "memberId",
            "IN",
            Array.map(invitees, ({ memberId }) => memberId),
          ),
        ),
      );

      if (invitedTeamMembers.length !== invitees.length)
        return yield* new InvalidArgumentException({
          message: "Every invited member must belong to the circle",
          argumentName: "invitees",
        });

      yield* tx.mutate.call.insert({
        id: callId,
        organizationId: ctx.orgId,
        teamId,
        postId,
        createdById: ctx.memberId,
        status: "scheduled",
        origin: origin ?? "call",
        scheduledFor,
        durationMinutes: durationMinutes ?? null,
        timeZone: timeZone ?? null,
        title: titleOrNull(title),
        note: note ?? null,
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

      yield* Effect.forEach(invitees, ({ participantId, memberId }) =>
        tx.mutate.callParticipant.insert({
          id: participantId,
          callId,
          kind: "member",
          identity: `member:${memberId}`,
          memberId,
          invitedAt: now,
          present: false,
          roomDevice: false,
          enrollsVoice: false,
          joinCount: 0,
          createdAt: now,
        }),
      );
    }),
  ),
  invite: defineEffectMutator(
    InviteToCallArgsSchema,
    Effect.fn("call.invite.client")(function* ({ args: { callId, members, emails }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const call = yield* findAccessibleCall({ callId, ctx });
      yield* assertCircleWritable(call.teamId);

      if (call.status !== "scheduled" && call.status !== "live")
        return yield* new NotAllowedException({
          message: "Invites only go out for upcoming or live calls",
        });

      const memberIds = Array.map(members, ({ memberId }) => memberId);
      const circleMembers = yield* tx.run(
        isActiveTeamMember(
          builder.teamMember.where("teamId", "=", call.teamId).where("memberId", "IN", memberIds),
        ),
      );

      if (circleMembers.length !== members.length)
        return yield* new InvalidArgumentException({
          message: "Every invited member must belong to the circle",
          argumentName: "members",
        });

      const existingParticipants = yield* tx.run(
        builder.callParticipant.where("callId", "=", callId).where("memberId", "IN", memberIds),
      );
      const existingInvites = yield* tx.run(
        builder.callInvite.where("callId", "=", callId).where(
          "email",
          "IN",
          Array.map(emails, ({ email }) => email),
        ),
      );

      yield* Effect.forEach(
        Array.filter(
          members,
          ({ memberId }) =>
            !Array.some(existingParticipants, (participant) => participant.memberId === memberId),
        ),
        ({ participantId, memberId }) =>
          tx.mutate.callParticipant.insert({
            id: participantId,
            callId,
            kind: "member",
            identity: `member:${memberId}`,
            memberId,
            invitedAt: now,
            present: false,
            roomDevice: false,
            enrollsVoice: false,
            joinCount: 0,
            createdAt: now,
          }),
        { discard: true },
      );
      yield* Effect.forEach(
        Array.filter(
          emails,
          ({ email }) => !Array.some(existingInvites, (invite) => invite.email === email),
        ),
        ({ inviteId, email }) =>
          tx.mutate.callInvite.insert({
            id: inviteId,
            callId,
            email,
            invitedById: ctx.memberId,
            createdAt: now,
          }),
        { discard: true },
      );
    }),
  ),
  cancel: defineEffectMutator(
    CancelCallArgsSchema,
    Effect.fn("call.cancel.client")(function* ({ args: { callId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const pairCall = yield* findPairCall({ callId, ctx });

      if (Option.isSome(pairCall)) {
        yield* plannedPairCall(pairCall.value);
        yield* tx.mutate.call.update({ id: callId, status: "cancelled", updatedAt: now });

        return;
      }

      const call = yield* findAccessibleCall({ callId, ctx });

      if (call.status !== "scheduled") return yield* new CallNotScheduledError({ callId });

      if (!(yield* managesCall({ call, ctx })))
        return yield* new NotAllowedException({
          message: "Only the organizer or a circle admin can cancel this call",
        });

      yield* tx.mutate.call.update({ id: callId, status: "cancelled", updatedAt: now });
    }),
  ),
  reschedule: defineEffectMutator(
    RescheduleCallArgsSchema,
    Effect.fn("call.reschedule.client")(function* ({
      args: { callId, eventId, scheduledFor, durationMinutes, timeZone },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const pairCall = yield* findPairCall({ callId, ctx });

      if (Option.isSome(pairCall)) {
        yield* reschedulePairCall({
          call: pairCall.value,
          move: { scheduledFor, durationMinutes, timeZone },
          now,
        });

        return;
      }

      const call = yield* findAccessibleCall({ callId, ctx });
      yield* assertCircleWritable(call.teamId);

      if (call.status !== "scheduled" || call.scheduledFor === null || call.startedAt !== null)
        return yield* new CallNotScheduledError({ callId });

      if (!(yield* managesCall({ call, ctx })))
        return yield* new NotAllowedException({
          message: "Only the organizer or a circle admin can move this call",
        });

      if (scheduledFor <= now)
        return yield* new InvalidArgumentException({
          message: "A scheduled call must start in the future",
          argumentName: "scheduledFor",
        });

      const nextDuration = durationMinutes ?? call.durationMinutes;

      if (scheduledFor === call.scheduledFor && nextDuration === call.durationMinutes) return;

      const { post, team } = yield* findLockedAccessiblePostWithTeam({ postId: call.postId, ctx });
      const feedEvent = yield* tx.run(
        builder.teamMessageBoardEvent.where("postId", "=", post.id).one(),
      );
      const answeredParticipants = yield* tx.run(
        builder.callParticipant.where("callId", "=", callId).where("rsvp", "IS NOT", null),
      );
      const answeredInvites = yield* tx.run(
        builder.callInvite.where("callId", "=", callId).where("rsvp", "IS NOT", null),
      );

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        kind: "callMoved",
        rootPostId: post.id,
        parentId: null,
        sortPath: buildSortPath(null, eventId),
        actorMemberId: ctx.memberId,
        callId,
        callScheduledFor: scheduledFor,
      });
      yield* adjustPostCounts({ postId: post.id, commentDelta: 0, eventDelta: 1 });
      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt: now,
        teamId: team.id,
        postId: post.id,
        actorId: ctx.memberId,
      });
      yield* Effect.transposeMapOption(
        Option.filter(Option.fromNullable(feedEvent), (event) =>
          advancesActivity(event.activitySortPath, eventId),
        ),
        (event) =>
          tx.mutate.teamMessageBoardEvent.update({ id: event.id, activitySortPath: eventId }),
      );
      yield* advanceTeamHead({ teamId: team.id, activityId: eventId });

      yield* tx.mutate.call.update({
        id: callId,
        scheduledFor,
        durationMinutes: nextDuration,
        timeZone: timeZone ?? call.timeZone,
        scheduleSequence: call.scheduleSequence + 1,
        updatedAt: now,
      });
      yield* Effect.forEach(
        answeredParticipants,
        ({ id }) =>
          tx.mutate.callParticipant.update({ id, rsvp: null, rsvpAt: null, rsvpSource: null }),
        { discard: true },
      );
      yield* Effect.forEach(
        answeredInvites,
        ({ id }) => tx.mutate.callInvite.update({ id, rsvp: null, rsvpAt: null, rsvpSource: null }),
        { discard: true },
      );
    }),
  ),
  rename: defineEffectMutator(
    RenameCallArgsSchema,
    Effect.fn("call.rename.client")(function* ({ args: { callId, title }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const pairCall = yield* findPairCall({ callId, ctx });

      if (Option.isSome(pairCall)) {
        if (pairCall.value.status === "cancelled")
          return yield* new NotAllowedException({ message: "A cancelled call can't be renamed" });

        yield* tx.mutate.call.update({ id: callId, title: titleOrNull(title), updatedAt: now });

        return;
      }

      const call = yield* findAccessibleCall({ callId, ctx });
      yield* assertCircleWritable(call.teamId);

      if (call.status === "cancelled")
        return yield* new NotAllowedException({ message: "A cancelled call can't be renamed" });

      if (!(yield* managesCall({ call, ctx })))
        return yield* new NotAllowedException({
          message: "Only the organizer or a circle admin can rename this call",
        });

      yield* tx.mutate.call.update({ id: callId, title: titleOrNull(title), updatedAt: now });
    }),
  ),
  rsvp: defineEffectMutator(
    RsvpCallArgsSchema,
    Effect.fn("call.rsvp.client")(function* ({ args: { callId, response }, ctx }) {
      const now = yield* Clock.currentTimeMillis;

      const pairCall = yield* findPairCall({ callId, ctx });

      if (Option.isSome(pairCall)) {
        yield* plannedPairCall(pairCall.value);
        yield* answerInvitation({ callId, response, ctx, now });

        return;
      }

      const call = yield* findAccessibleCall({ callId, ctx });
      yield* assertCircleWritable(call.teamId);

      if (call.status !== "scheduled") return yield* new CallNotScheduledError({ callId });

      yield* answerInvitation({ callId, response, ctx, now });
    }),
  ),
  shareRecap: defineEffectMutator(
    ShareCallRecapArgsSchema,
    Effect.fn("call.shareRecap.client")(function* ({ args: { callId, token }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const call = yield* findAccessibleCall({ callId, ctx });
      yield* assertCircleWritable(call.teamId);

      if (call.status !== "ended")
        return yield* new NotAllowedException({
          message: "Only an ended call's recap can be shared",
        });

      if (call.recapDeletedAt !== null)
        return yield* new NotAllowedException({ message: "A deleted recap can't be shared" });

      if (call.recapShareToken !== null) return;

      yield* tx.mutate.call.update({
        id: callId,
        recapShareToken: token,
        recapSharedAt: now,
        recapSharedById: ctx.memberId,
        updatedAt: now,
      });
    }),
  ),
  unshareRecap: defineEffectMutator(
    UnshareCallRecapArgsSchema,
    Effect.fn("call.unshareRecap.client")(function* ({ args: { callId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* findAccessibleCall({ callId, ctx });

      yield* tx.mutate.call.update({
        id: callId,
        recapShareToken: null,
        recapSharedAt: null,
        recapSharedById: null,
        updatedAt: now,
      });
    }),
  ),
};
