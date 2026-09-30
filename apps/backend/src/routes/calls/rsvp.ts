import type { PublicRecapQueryError } from "@reintersect/effect/errors";
import { createHmac } from "node:crypto";
import {
  Headers,
  HttpApiBuilder,
  HttpApiError,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import {
  CALL_INVITE_INCLUDE,
  invalidatePublicRecaps,
  prepareCallInviteCalendar,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  CalendarPartstat,
  hashSecret,
  readPublicRsvp,
  recordCalendarRsvp,
  recordInviteRsvp,
  requireRow,
  timingSafeEqualHex,
} from "@reintersect/effect/calls";
import {
  CallLinkInvalidError,
  CallRsvpAttendeeNotFoundError,
  CallRsvpCalendarUnavailableError,
  CallRsvpPayloadError,
  CallRsvpSignatureError,
} from "@reintersect/effect/errors";
import { Clock, Config, Duration, Effect, Option, Predicate, Redacted, Schema } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { withCallInfrastructureErrors } from "./errors";
import { consumeCallRateLimit } from "./rateLimits";

export const CALL_RSVP_SIGNATURE_HEADER = "x-reintersect-signature";

const INVITE_CALENDAR_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Disposition": 'attachment; filename="invite.ics"',
};

const CALL_UID_SUFFIX = "@reintersect.com";
const CALENDAR_REPLY_TOLERANCE = Duration.hours(1);

const CalendarReply = Schema.parseJson(
  Schema.Struct({
    uid: Schema.String,
    email: Schema.String,
    partstat: CalendarPartstat,
    receivedAt: Schema.Number,
  }),
);

const signatureError = (reason: CallRsvpSignatureError["reason"]) =>
  new CallRsvpSignatureError({ reason });

const verifiedCalendarReply = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const secret = yield* Config.redacted("CALL_RSVP_INBOUND_SECRET").pipe(
    Effect.tapError(() => Effect.logError("CALL_RSVP_INBOUND_SECRET is not configured")),
    Effect.mapError(() => new HttpApiError.ServiceUnavailable()),
  );
  const nowMs = yield* Clock.currentTimeMillis;

  const signature = yield* Option.match(Headers.get(request.headers, CALL_RSVP_SIGNATURE_HEADER), {
    onNone: () => Effect.fail(signatureError("missing")),
    onSome: Effect.succeed,
  });
  const raw = yield* request.text.pipe(Effect.mapError(() => new CallRsvpPayloadError()));
  const expected = createHmac("sha256", Redacted.value(secret)).update(raw).digest("hex");

  if (!timingSafeEqualHex(expected, signature.trim())) return yield* signatureError("mismatch");

  const reply = yield* Schema.decodeUnknown(CalendarReply)(raw).pipe(
    Effect.mapError(() => new CallRsvpPayloadError()),
  );

  if (Math.abs(nowMs - reply.receivedAt) > Duration.toMillis(CALENDAR_REPLY_TOLERANCE)) {
    return yield* signatureError("stale");
  }

  return reply;
});

const withRsvpQueryErrors = <A, E, R>(self: Effect.Effect<A, E | PublicRecapQueryError, R>) =>
  Effect.catchIf(
    self,
    (error): error is PublicRecapQueryError => Predicate.isTagged(error, "PublicRecapQueryError"),
    ({ operation }) =>
      Effect.fail(new DbError({ message: `The RSVP page could not be read (${operation})` })),
  );

export const CallRsvpApiLive = HttpApiBuilder.group(Api, "CallRsvp", (handlers) =>
  handlers
    .handle(
      "getCallRsvp",
      Effect.fn("calls.rsvp.get")(function* ({ path: { token } }) {
        yield* consumeCallRateLimit({ rule: "rsvpRead", subject: hashSecret(token) });

        return yield* readPublicRsvp(token);
      }, withRsvpQueryErrors),
    )
    .handle(
      "getCallRsvpCalendar",
      Effect.fn("calls.rsvp.calendarFile")(function* ({ path: { token } }) {
        const db = yield* PrismaService;

        yield* consumeCallRateLimit({ rule: "rsvpRead", subject: hashSecret(token) });

        const invite = yield* db.callInvite
          .findUnique({ where: { tokenHash: hashSecret(token) }, include: CALL_INVITE_INCLUDE })
          .pipe(requireRow(() => new CallLinkInvalidError({ reason: "unknown" })));
        const calendar = yield* prepareCallInviteCalendar({ invite, token }).pipe(
          Effect.catchTag("IcsError", (error) => Effect.die(error)),
        );
        const content = yield* Option.match(calendar, {
          onNone: () => Effect.fail(new CallRsvpCalendarUnavailableError()),
          onSome: Effect.succeed,
        });

        return HttpServerResponse.text(content, {
          contentType: "text/calendar; charset=utf-8",
          headers: INVITE_CALENDAR_HEADERS,
        });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "recordCallRsvp",
      Effect.fn("calls.rsvp.record")(function* ({ payload: { inviteToken, response } }) {
        yield* consumeCallRateLimit({ rule: "rsvp", subject: hashSecret(inviteToken) });

        const nowMs = yield* Clock.currentTimeMillis;
        const { call } = yield* recordInviteRsvp({ inviteToken, response, source: "email", nowMs });

        yield* invalidatePublicRecaps({ callIds: [call.id] });

        return {
          title: call.title?.trim() || null,
          scheduledFor: call.scheduledFor?.getTime() ?? null,
          response,
          shareToken: call.shareToken,
        };
      }, withCallInfrastructureErrors),
    )
    .handle(
      "recordCalendarRsvp",
      Effect.fn("calls.rsvp.calendar")(function* () {
        const { uid, email, partstat, receivedAt } = yield* verifiedCalendarReply;

        if (!uid.endsWith(CALL_UID_SUFFIX)) return yield* new CallRsvpAttendeeNotFoundError();

        const callId = uid.slice(0, -CALL_UID_SUFFIX.length);

        const { participantKind } = yield* recordCalendarRsvp({
          callId,
          email,
          partstat,
          nowMs: receivedAt,
        });

        yield* invalidatePublicRecaps({ callIds: [callId] }).pipe(
          Effect.when(() => participantKind === "guest"),
        );

        return { status: "ok" as const };
      }, withCallInfrastructureErrors),
    ),
);
