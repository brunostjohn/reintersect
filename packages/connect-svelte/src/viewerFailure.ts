import type { ViewerQueryFailure } from "./types";
import { Match, Schema } from "effect";

const HTTP_UNAUTHORIZED = 401;

const HTTP_FORBIDDEN = 403;

const HTTP_NOT_FOUND = 404;

export class ViewerRequestError extends Schema.TaggedError<ViewerRequestError>()(
  "ViewerRequestError",
  {
    status: Schema.Number,
    reason: Schema.NullOr(Schema.String),
    displayName: Schema.optional(Schema.String),
  },
) {}

export class ViewerTimeoutError extends Schema.TaggedError<ViewerTimeoutError>()(
  "ViewerTimeoutError",
  { timeoutMs: Schema.Number },
) {}

const requestFailure = Match.type<ViewerRequestError>().pipe(
  Match.withReturnType<ViewerQueryFailure>(),
  Match.when({ status: HTTP_NOT_FOUND, reason: "ConnectLinkInvalidError" }, () => "invalid"),
  Match.when({ status: HTTP_NOT_FOUND, reason: "NotFoundError" }, () => "missing"),
  Match.when(
    { status: HTTP_UNAUTHORIZED, reason: "ConnectViewSignInRequiredError" },
    () => "signIn",
  ),
  Match.when({ status: HTTP_FORBIDDEN, reason: "ConnectViewNotOnRosterError" }, () => "notMember"),
  Match.orElse(() => "failed"),
);

export const viewerQueryFailure = (error: unknown) =>
  error instanceof ViewerRequestError ? requestFailure(error) : ("failed" as const);

export const viewerSignedInAs = (error: unknown) =>
  error instanceof ViewerRequestError ? (error.displayName ?? null) : null;
