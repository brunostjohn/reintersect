import {
  ReintersectApiKeyExpiredError,
  ReintersectApiKeyInvalidError,
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
} from "@reintersect/api/errors";
import { Match, Option, pipe, Schema } from "effect";
import { reintersectApiErrorFields } from "@/public/errors";

const VerificationErrorSchema = Schema.Struct({ code: Schema.optional(Schema.String) });

export const invalidApiKey = () =>
  new ReintersectApiKeyInvalidError(reintersectApiErrorFields("The API key is invalid."));

export const authenticationUnavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("API key verification is temporarily unavailable."),
  );

export const verificationError = (error: unknown) => {
  const code = pipe(
    Schema.decodeUnknownOption(VerificationErrorSchema)(error),
    Option.flatMap(({ code: value }) => Option.fromNullable(value)),
    Option.getOrUndefined,
  );

  return Match.value(code).pipe(
    Match.when(
      "KEY_EXPIRED",
      () => new ReintersectApiKeyExpiredError(reintersectApiErrorFields("The API key expired.")),
    ),
    Match.when(
      (value) => value === "RATE_LIMITED" || value === "USAGE_EXCEEDED",
      () =>
        new ReintersectApiRateLimitExceededError(
          reintersectApiErrorFields("The API key rate limit was exceeded."),
        ),
    ),
    Match.orElse(invalidApiKey),
  );
};
