import { Schema } from "effect";
import { AppPublishRequestStatusSchema } from "./schemas";

export class AppPublishRequestNotFoundError extends Schema.TaggedError<AppPublishRequestNotFoundError>()(
  "AppPublishRequestNotFoundError",
  { requestId: Schema.String },
) {}

export class AppPublishRequestNotPermittedError extends Schema.TaggedError<AppPublishRequestNotPermittedError>()(
  "AppPublishRequestNotPermittedError",
  { requestId: Schema.String },
) {}

export class AppPublishRequestDecidedError extends Schema.TaggedError<AppPublishRequestDecidedError>()(
  "AppPublishRequestDecidedError",
  { requestId: Schema.String, status: AppPublishRequestStatusSchema },
) {}

export const AppPublishBlockedReason = Schema.Literal("env-missing", "manifest-invalid");

export class AppPublishRequestBlockedError extends Schema.TaggedError<AppPublishRequestBlockedError>()(
  "AppPublishRequestBlockedError",
  { requestId: Schema.String, reason: AppPublishBlockedReason, message: Schema.String },
) {}

export class AppPublishFailedError extends Schema.TaggedError<AppPublishFailedError>()(
  "AppPublishFailedError",
  { requestId: Schema.String },
) {}
