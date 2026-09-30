import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export const CallRsvpResponse = Schema.Literal("going", "maybe", "declined");
export type CallRsvpResponse = Schema.Schema.Type<typeof CallRsvpResponse>;

export const CallRsvpClosedReason = Schema.Literal("live", "ended", "cancelled");
export type CallRsvpClosedReason = Schema.Schema.Type<typeof CallRsvpClosedReason>;

export class CallRsvpClosedError extends Schema.TaggedError<CallRsvpClosedError>()(
  "CallRsvpClosedError",
  { reason: CallRsvpClosedReason },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallRsvpCalendarUnavailableError extends Schema.TaggedError<CallRsvpCalendarUnavailableError>()(
  "CallRsvpCalendarUnavailableError",
  {},
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class CallRsvpAttendeeNotFoundError extends Schema.TaggedError<CallRsvpAttendeeNotFoundError>()(
  "CallRsvpAttendeeNotFoundError",
  {},
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallRsvpSignatureReason = Schema.Literal("missing", "mismatch", "stale");
export type CallRsvpSignatureReason = Schema.Schema.Type<typeof CallRsvpSignatureReason>;

export class CallRsvpSignatureError extends Schema.TaggedError<CallRsvpSignatureError>()(
  "CallRsvpSignatureError",
  { reason: CallRsvpSignatureReason },
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class CallRsvpPayloadError extends Schema.TaggedError<CallRsvpPayloadError>()(
  "CallRsvpPayloadError",
  {},
  HttpApiSchema.annotations({ status: 400 }),
) {}
