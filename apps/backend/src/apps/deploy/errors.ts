import { Schema } from "effect";

export const GithubOidcRejection = Schema.Literal(
  "Malformed",
  "UnsupportedAlgorithm",
  "UnknownKey",
  "SignatureMismatch",
  "InvalidClaims",
  "IssuerMismatch",
  "AudienceMismatch",
  "Expired",
  "NotYetValid",
);
export type GithubOidcRejection = typeof GithubOidcRejection.Type;

export class GithubOidcTokenRejectedError extends Schema.TaggedError<GithubOidcTokenRejectedError>()(
  "GithubOidcTokenRejectedError",
  { reason: GithubOidcRejection },
) {}

export class GithubOidcJwksUnavailableError extends Schema.TaggedError<GithubOidcJwksUnavailableError>()(
  "GithubOidcJwksUnavailableError",
  {},
) {}
