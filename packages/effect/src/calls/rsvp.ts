import type { Prisma } from "@reintersect/database";
import type { Call, CallRsvp, CallRsvpSource } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Schema } from "effect";
import {
  CallLinkInvalidError,
  CallRsvpAttendeeNotFoundError,
  CallRsvpClosedError,
} from "#errors/index";
import { AnalyticsService } from "#services/analytics/index";
import { loadMemberSubject } from "./analytics";
import { requireRow } from "./rows";
import { hashSecret } from "./secrets";

export const CalendarPartstat = Schema.Literal("ACCEPTED", "TENTATIVE", "DECLINED");
export type CalendarPartstat = Schema.Schema.Type<typeof CalendarPartstat>;

export const CALENDAR_PARTSTAT_RESPONSES: Readonly<Record<CalendarPartstat, CallRsvp>> = {
  ACCEPTED: "going",
  TENTATIVE: "maybe",
  DECLINED: "declined",
};

const RSVP_CALL_INCLUDE = {
  post: { select: { title: true, aiGeneratedTitle: true } },
} satisfies Prisma.CallInclude;

interface RsvpWrite {
  readonly rsvp: CallRsvp;
  readonly rsvpAt: Date;
  readonly rsvpSource: CallRsvpSource;
}

type CalendarAttendee =
  | { readonly kind: "guest"; readonly inviteId: string }
  | { readonly kind: "member"; readonly participantId: string; readonly memberId: string };

const requireScheduled = (call: Pick<Call, "status">) =>
  call.status === "scheduled"
    ? Effect.void
    : Effect.fail(new CallRsvpClosedError({ reason: call.status }));

interface WriteInviteRsvpOptions {
  readonly callId: string;
  readonly inviteId: string;
  readonly data: RsvpWrite;
}

const writeInviteRsvp = Effect.fn("calls.rsvp.writeInvite")(function* ({
  callId,
  inviteId,
  data,
}: WriteInviteRsvpOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.all(
      [
        db.callInvite.update({ where: { id: inviteId }, data }),
        db.callParticipant.updateMany({ where: { callId, inviteId }, data }),
      ],
      { discard: true },
    ),
  );
});

interface CaptureRsvpOptions {
  readonly call: Pick<Call, "id" | "teamId">;
  readonly memberId: string;
  readonly participantKind: "member" | "guest";
  readonly data: RsvpWrite;
}

const captureRsvp = Effect.fn("calls.rsvp.capture")(function* ({
  call,
  memberId,
  participantKind,
  data,
}: CaptureRsvpOptions) {
  const analytics = yield* AnalyticsService;

  const subject = yield* loadMemberSubject({ memberId, circleId: call.teamId });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_rsvp_recorded", {
        call_id: call.id,
        participant_kind: participantKind,
        response: data.rsvp,
        source: data.rsvpSource,
      }),
  });
});

export interface RecordInviteRsvpOptions {
  readonly inviteToken: string;
  readonly response: CallRsvp;
  readonly source: CallRsvpSource;
  readonly nowMs: number;
}

export const recordInviteRsvp = Effect.fn("calls.recordInviteRsvp")(function* ({
  inviteToken,
  response,
  source,
  nowMs,
}: RecordInviteRsvpOptions) {
  const db = yield* PrismaService;

  const invite = yield* db.callInvite
    .findUnique({
      where: { tokenHash: hashSecret(inviteToken) },
      include: { call: { include: RSVP_CALL_INCLUDE } },
    })
    .pipe(requireRow(() => new CallLinkInvalidError({ reason: "unknown" })));

  if (invite.cancelledAt !== null)
    return yield* new CallLinkInvalidError({ reason: "inviteRevoked" });

  yield* requireScheduled(invite.call);
  yield* Effect.annotateCurrentSpan({ "call.id": invite.callId, "call.rsvp": response });

  const data = { rsvp: response, rsvpAt: new Date(nowMs), rsvpSource: source };

  yield* writeInviteRsvp({ callId: invite.callId, inviteId: invite.id, data });
  yield* captureRsvp({
    call: invite.call,
    memberId: invite.call.createdById,
    participantKind: "guest",
    data,
  });

  return { call: invite.call, response };
});

interface FindCalendarAttendeeOptions {
  readonly callId: string;
  readonly email: string;
}

const findCalendarAttendee = Effect.fn("calls.rsvp.findCalendarAttendee")(function* ({
  callId,
  email,
}: FindCalendarAttendeeOptions) {
  const db = yield* PrismaService;

  const address = { equals: email.trim(), mode: "insensitive" } as const;
  const invite = yield* db.callInvite.findFirst({
    where: { callId, email: address, cancelledAt: null },
    select: { id: true },
  });

  if (invite !== null) return Option.some<CalendarAttendee>({ kind: "guest", inviteId: invite.id });

  const participant = yield* db.callParticipant.findFirst({
    where: {
      callId,
      kind: "member",
      invitedAt: { not: null },
      member: { deactivated: false, user: { email: address } },
    },
    select: { id: true, memberId: true },
  });

  return Option.flatMap(Option.fromNullable(participant), ({ id, memberId }) =>
    Option.map(
      Option.fromNullable(memberId),
      (resolved): CalendarAttendee => ({ kind: "member", participantId: id, memberId: resolved }),
    ),
  );
});

export interface RecordCalendarRsvpOptions {
  readonly callId: string;
  readonly email: string;
  readonly partstat: CalendarPartstat;
  readonly nowMs: number;
}

export const recordCalendarRsvp = Effect.fn("calls.recordCalendarRsvp")(function* ({
  callId,
  email,
  partstat,
  nowMs,
}: RecordCalendarRsvpOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call
    .findUnique({ where: { id: callId }, include: RSVP_CALL_INCLUDE })
    .pipe(requireRow(() => new CallRsvpAttendeeNotFoundError()));
  const attendee = yield* findCalendarAttendee({ callId, email }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new CallRsvpAttendeeNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  yield* requireScheduled(call);

  const response = CALENDAR_PARTSTAT_RESPONSES[partstat];
  const data = { rsvp: response, rsvpAt: new Date(nowMs), rsvpSource: "calendar" as const };

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.rsvp": response });
  yield* Match.value(attendee).pipe(
    Match.discriminatorsExhaustive("kind")({
      guest: ({ inviteId }) =>
        writeInviteRsvp({ callId, inviteId, data }).pipe(
          Effect.zipRight(
            captureRsvp({ call, memberId: call.createdById, participantKind: "guest", data }),
          ),
        ),
      member: ({ participantId, memberId }) =>
        db.callParticipant
          .update({ where: { id: participantId }, data })
          .pipe(Effect.zipRight(captureRsvp({ call, memberId, participantKind: "member", data }))),
    }),
  );

  return { call, response, participantKind: attendee.kind };
});
