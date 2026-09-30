import { DateTime, Effect, Schema } from "effect";
import { createEvent } from "ics";

export class IcsError extends Schema.TaggedError<IcsError>()("IcsError", {
  reason: Schema.String,
}) {}

interface CallIcsPerson {
  readonly name: string;
  readonly email: string;
}

interface CallIcsAttendee {
  readonly name?: string;
  readonly email: string;
}

interface BuildCallIcsOptions {
  readonly callId: string;
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly startMs: number;
  readonly durationMinutes: number;
  readonly sequence: number;
  readonly method: "REQUEST" | "CANCEL";
  readonly organizer: CallIcsPerson;
  readonly attendees: readonly CallIcsAttendee[];
}

interface GoogleCalendarUrlOptions {
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly startMs: number;
  readonly durationMinutes: number;
}

const MILLISECONDS_PER_MINUTE = 60_000;

export const buildCallIcs = Effect.fn("calls.buildCallIcs")(function* (
  options: BuildCallIcsOptions,
) {
  const { error, value } = createEvent({
    uid: `${options.callId}@reintersect.com`,
    productId: "reintersect",
    method: options.method,
    sequence: options.sequence,
    title: options.title,
    description: options.description,
    url: options.url,
    location: options.url,
    start: options.startMs,
    startInputType: "utc",
    startOutputType: "utc",
    duration: { minutes: options.durationMinutes },
    status: options.method === "CANCEL" ? "CANCELLED" : "CONFIRMED",
    organizer: { name: options.organizer.name, email: options.organizer.email },
    attendees: options.attendees.map((attendee) => ({
      name: attendee.name ?? attendee.email,
      email: attendee.email,
      rsvp: true,
      partstat: "NEEDS-ACTION",
      role: "REQ-PARTICIPANT",
    })),
  });

  if (error) return yield* new IcsError({ reason: error.message });
  if (value === null)
    return yield* new IcsError({ reason: "The calendar event produced no output" });

  return value;
});

const formatCalendarInstant = (ms: number) =>
  DateTime.formatIso(DateTime.unsafeMake(ms))
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

export const googleCalendarUrl = ({
  title,
  description,
  url,
  startMs,
  durationMinutes,
}: GoogleCalendarUrlOptions) => {
  const endMs = startMs + durationMinutes * MILLISECONDS_PER_MINUTE;

  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${formatCalendarInstant(startMs)}/${formatCalendarInstant(endMs)}`,
    details: `${description}\n\n${url}`,
    location: url,
  });

  return `https://calendar.google.com/calendar/render?${query.toString()}`;
};
