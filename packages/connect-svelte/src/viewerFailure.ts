import type { ViewerQueryFailure } from "./types";
import { Match, Schema } from "effect";

const HTTP_NOT_FOUND = 404;

export class ViewerRequestError extends Schema.TaggedError<ViewerRequestError>()(
  "ViewerRequestError",
  { status: Schema.Number, reason: Schema.NullOr(Schema.String) },
) {}

export class ViewerTimeoutError extends Schema.TaggedError<ViewerTimeoutError>()(
  "ViewerTimeoutError",
  { timeoutMs: Schema.Number },
) {}

const notFoundReason = (error: unknown) =>
  error instanceof ViewerRequestError && error.status === HTTP_NOT_FOUND ? error.reason : null;

export const viewerQueryFailure = (error: unknown) =>
  Match.value(notFoundReason(error)).pipe(
    Match.when("ConnectLinkInvalidError", (): ViewerQueryFailure => "invalid"),
    Match.when("NotFoundError", (): ViewerQueryFailure => "missing"),
    Match.orElse((): ViewerQueryFailure => "failed"),
  );
