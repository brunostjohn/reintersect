import type { CalendarReply } from "#reply";
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "@effect/platform";
import { Array, Clock, Duration, Effect, Match, Option, pipe, Schedule } from "effect";
import PostalMime, { type Email } from "postal-mime";
import { InboundDeliveryError, InboundMimeError } from "#errors";
import { WorkerEnv } from "#platform";
import { parseCalendarReply } from "#reply";
import { signBody } from "#signature";

export const CALL_RSVP_SIGNATURE_HEADER = "x-reintersect-signature";

const CALENDAR_TYPES = new Set(["text/calendar", "application/ics"]);

const RETRY_SCHEDULE = Schedule.exponential(Duration.millis(250)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export interface InboundEmail {
  readonly from: string;
  readonly raw: ReadableStream | string;
}

const parseMime = (raw: InboundEmail["raw"]) =>
  Effect.tryPromise({
    try: () => PostalMime.parse(raw, { attachmentEncoding: "utf8" }),
    catch: () => new InboundMimeError(),
  });

const headerSender = (email: Email) =>
  pipe(
    Option.fromNullable(email.from),
    Option.flatMap((from) => Option.fromNullable(from.address)),
  );

const findReply = (email: Email, envelopeFrom: string) =>
  pipe(
    email.attachments,
    Array.filter(({ mimeType }) => CALENDAR_TYPES.has(mimeType.toLowerCase())),
    Array.findFirst(({ content }) =>
      typeof content === "string"
        ? parseCalendarReply({
            ics: content,
            sender: Option.orElse(headerSender(email), () => Option.some(envelopeFrom)),
          })
        : Option.none(),
    ),
  );

const deliveryOutcome = (response: HttpClientResponse.HttpClientResponse) =>
  Match.value(response.status).pipe(
    Match.when(
      (status) => status >= 200 && status < 300,
      () => Effect.succeed("recorded" as const),
    ),
    Match.when(
      (status) => status === 404 || status === 409,
      () => Effect.succeed("ignored" as const),
    ),
    Match.orElse((status) => Effect.fail(new InboundDeliveryError({ status }))),
  );

const isTransient = (error: InboundDeliveryError) =>
  error.status === undefined || error.status >= 500 || error.status === 429;

const deliverReply = Effect.fn("rsvpMail.deliverReply")(function* (reply: CalendarReply) {
  const env = yield* WorkerEnv;
  const client = yield* HttpClient.HttpClient;

  const receivedAt = yield* Clock.currentTimeMillis;
  const body = JSON.stringify({ ...reply, receivedAt });
  const signature = yield* signBody(env.CALL_RSVP_INBOUND_SECRET, body);
  const request = HttpClientRequest.post(env.CALL_RSVP_INBOUND_URL).pipe(
    HttpClientRequest.setHeader(CALL_RSVP_SIGNATURE_HEADER, signature),
    HttpClientRequest.bodyText(body, "application/json"),
  );

  return yield* client.execute(request).pipe(
    Effect.catchTags({
      RequestError: () => Effect.fail(new InboundDeliveryError({})),
      ResponseError: ({ response }) =>
        Effect.fail(new InboundDeliveryError({ status: response.status })),
    }),
    Effect.flatMap(deliveryOutcome),
    Effect.retry({ schedule: RETRY_SCHEDULE, while: isTransient }),
  );
});

export const handleInboundEmail = Effect.fn("rsvpMail.handleInboundEmail")(function* (
  message: InboundEmail,
) {
  const email = yield* parseMime(message.raw);
  const reply = findReply(email, message.from);

  if (Option.isNone(reply)) {
    return yield* Effect.logInfo("Dropping mail without a calendar reply", {
      calendarParts: Array.filter(email.attachments, ({ mimeType }) =>
        CALENDAR_TYPES.has(mimeType.toLowerCase()),
      ).length,
    });
  }

  const outcome = yield* deliverReply(reply.value);

  yield* Effect.logInfo("Calendar reply delivered", {
    uid: reply.value.uid,
    partstat: reply.value.partstat,
    outcome,
  });

  return outcome;
});
