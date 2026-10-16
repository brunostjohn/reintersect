import { Schema } from "effect";

export class ReintersectTokenInvalidError extends Schema.TaggedError<ReintersectTokenInvalidError>()(
  "ReintersectTokenInvalidError",
  {
    message: Schema.String,
    reason: Schema.Literal(
      "Missing",
      "Malformed",
      "UnsupportedAlgorithm",
      "WrongType",
      "UnknownKey",
      "KeysUnavailable",
      "SignatureMismatch",
      "IssuerMismatch",
      "AudienceMismatch",
      "AppMismatch",
      "Expired",
      "NotYetValid",
      "InvalidClaims",
    ),
  },
) {}

export const tokenInvalid = (reason: ReintersectTokenInvalidError["reason"]) =>
  new ReintersectTokenInvalidError({ message: "The Reintersect token is not valid.", reason });
