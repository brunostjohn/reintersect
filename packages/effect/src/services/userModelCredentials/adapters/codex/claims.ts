import { Option, pipe, Schema } from "effect";
import { AUTH_CLAIM } from "#services/userModelCredentials/adapters/codex/constants";

const AuthClaimSchema = Schema.Struct({
  chatgpt_account_id: Schema.optional(Schema.String),
});

const IdTokenClaimsSchema = Schema.Struct({
  email: Schema.optional(Schema.String),
  [AUTH_CLAIM]: Schema.optional(AuthClaimSchema),
});

const decodePayload = Option.liftThrowable((token: string) => {
  const [, payload] = token.split(".");

  if (!payload) throw new Error("id token has no payload segment");

  return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as unknown;
});

const nonEmpty = (value: string | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.filter((candidate) => candidate.length > 0),
  );

export interface CodexIdentity {
  readonly email: string | null;
  readonly accountId: string | null;
}

const ANONYMOUS: CodexIdentity = { email: null, accountId: null };

export const readCodexIdentity = (idToken: string | undefined): CodexIdentity =>
  pipe(
    Option.fromNullable(idToken),
    Option.flatMap(decodePayload),
    Option.flatMap((payload) => Schema.decodeUnknownOption(IdTokenClaimsSchema)(payload)),
    Option.map((claims) => ({
      email: Option.getOrNull(nonEmpty(claims.email)),
      accountId: Option.getOrNull(
        pipe(
          Option.fromNullable(claims[AUTH_CLAIM]),
          Option.flatMap((auth) => nonEmpty(auth.chatgpt_account_id)),
        ),
      ),
    })),
    Option.getOrElse(() => ANONYMOUS),
  );
