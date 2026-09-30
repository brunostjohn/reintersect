import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export const CallsConfiguredService = Schema.Literal("livekit", "deepgram");
export type CallsConfiguredService = Schema.Schema.Type<typeof CallsConfiguredService>;

export class CallsConfigurationError extends Schema.TaggedError<CallsConfigurationError>()(
  "CallsConfigurationError",
  {
    service: CallsConfiguredService,
    message: Schema.String,
  },
) {}

export class CallNotFoundError extends Schema.TaggedError<CallNotFoundError>()(
  "CallNotFoundError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallAccessDeniedReason = Schema.Literal("notMember", "notAllowed");
export type CallAccessDeniedReason = Schema.Schema.Type<typeof CallAccessDeniedReason>;

export class CallAccessDeniedError extends Schema.TaggedError<CallAccessDeniedError>()(
  "CallAccessDeniedError",
  { callId: Schema.String, reason: CallAccessDeniedReason },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export const CallNotJoinableReason = Schema.Literal(
  "tooEarly",
  "ended",
  "cancelled",
  "lobby",
  "full",
  "guestsFull",
);
export type CallNotJoinableReason = Schema.Schema.Type<typeof CallNotJoinableReason>;

export class CallNotJoinableError extends Schema.TaggedError<CallNotJoinableError>()(
  "CallNotJoinableError",
  { callId: Schema.String, reason: CallNotJoinableReason },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallNotLiveError extends Schema.TaggedError<CallNotLiveError>()("CallNotLiveError", {
  callId: Schema.String,
}) {}

export class AnotherCallLiveError extends Schema.TaggedError<AnotherCallLiveError>()(
  "AnotherCallLiveError",
  { postId: Schema.String, callId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export const CallLinkInvalidReason = Schema.Literal(
  "unknown",
  "rotated",
  "ended",
  "cancelled",
  "inviteRevoked",
);
export type CallLinkInvalidReason = Schema.Schema.Type<typeof CallLinkInvalidReason>;

export class CallLinkInvalidError extends Schema.TaggedError<CallLinkInvalidError>()(
  "CallLinkInvalidError",
  { reason: CallLinkInvalidReason },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallGuestUnauthorizedReason = Schema.Literal(
  "malformed",
  "unknown",
  "mismatch",
  "expired",
  "ended",
);
export type CallGuestUnauthorizedReason = Schema.Schema.Type<typeof CallGuestUnauthorizedReason>;

export class CallGuestUnauthorizedError extends Schema.TaggedError<CallGuestUnauthorizedError>()(
  "CallGuestUnauthorizedError",
  { reason: CallGuestUnauthorizedReason },
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class CallChatClosedError extends Schema.TaggedError<CallChatClosedError>()(
  "CallChatClosedError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallChatMessageNotFoundError extends Schema.TaggedError<CallChatMessageNotFoundError>()(
  "CallChatMessageNotFoundError",
  { callId: Schema.String, messageId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallChatMessageInvalidReason = Schema.Literal("empty", "tooLong", "invalid", "quote");
export type CallChatMessageInvalidReason = Schema.Schema.Type<typeof CallChatMessageInvalidReason>;

export class CallChatMessageInvalidError extends Schema.TaggedError<CallChatMessageInvalidError>()(
  "CallChatMessageInvalidError",
  { reason: CallChatMessageInvalidReason },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class CallChatReactionInvalidError extends Schema.TaggedError<CallChatReactionInvalidError>()(
  "CallChatReactionInvalidError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export const CallGuestNameInvalidReason = Schema.Literal(
  "empty",
  "tooLong",
  "url",
  "notPrintable",
  "taken",
);
export type CallGuestNameInvalidReason = Schema.Schema.Type<typeof CallGuestNameInvalidReason>;

export class CallGuestNameInvalidError extends Schema.TaggedError<CallGuestNameInvalidError>()(
  "CallGuestNameInvalidError",
  { reason: CallGuestNameInvalidReason },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export const CallRecapUnavailableReason = Schema.Literal("unknown", "expired", "notReady");
export type CallRecapUnavailableReason = Schema.Schema.Type<typeof CallRecapUnavailableReason>;

export class CallRecapUnavailableError extends Schema.TaggedError<CallRecapUnavailableError>()(
  "CallRecapUnavailableError",
  { reason: CallRecapUnavailableReason },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class PublicRecapQueryError extends Schema.TaggedError<PublicRecapQueryError>()(
  "PublicRecapQueryError",
  { operation: Schema.String },
) {}

export class CallNudgeAlreadySentError extends Schema.TaggedError<CallNudgeAlreadySentError>()(
  "CallNudgeAlreadySentError",
  { callId: Schema.String, memberId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export const CallNudgeTargetInvalidReason = Schema.Literal("notMember", "present");
export type CallNudgeTargetInvalidReason = Schema.Schema.Type<typeof CallNudgeTargetInvalidReason>;

export class CallNudgeTargetInvalidError extends Schema.TaggedError<CallNudgeTargetInvalidError>()(
  "CallNudgeTargetInvalidError",
  { callId: Schema.String, memberId: Schema.String, reason: CallNudgeTargetInvalidReason },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export const CallOffRecordRefusedReason = Schema.Literal("notLive", "notPresent");
export type CallOffRecordRefusedReason = Schema.Schema.Type<typeof CallOffRecordRefusedReason>;

export class CallOffRecordRefusedError extends Schema.TaggedError<CallOffRecordRefusedError>()(
  "CallOffRecordRefusedError",
  { callId: Schema.String, reason: CallOffRecordRefusedReason },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallRecapNotDeletableError extends Schema.TaggedError<CallRecapNotDeletableError>()(
  "CallRecapNotDeletableError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallLiveItemNotFoundError extends Schema.TaggedError<CallLiveItemNotFoundError>()(
  "CallLiveItemNotFoundError",
  { callId: Schema.String, itemId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallLiveItemRefusedReason = Schema.Literal(
  "notLive",
  "notPresent",
  "dismissed",
  "notReassignable",
  "unknownParticipant",
);
export type CallLiveItemRefusedReason = Schema.Schema.Type<typeof CallLiveItemRefusedReason>;

export class CallLiveItemRefusedError extends Schema.TaggedError<CallLiveItemRefusedError>()(
  "CallLiveItemRefusedError",
  { callId: Schema.String, itemId: Schema.String, reason: CallLiveItemRefusedReason },
  HttpApiSchema.annotations({ status: 409 }),
) {}
