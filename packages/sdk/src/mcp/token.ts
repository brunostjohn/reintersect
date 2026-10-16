import type { Keyring } from "./jwks";
import type { ReintersectAuthInfo } from "./types";
import { Array, Clock, Duration, Effect, Either, Encoding, Option, Schema, String } from "effect";
import {
  CALL_TOKEN_MAX_LIFETIME,
  ES256_SIGNATURE_BYTES,
  REINTERSECT_CALL_TOKEN_TYPE,
  REINTERSECT_TOKEN_CLIENT_ID,
  TOKEN_CLOCK_SKEW,
} from "./constants";
import { tokenInvalid } from "./errors";
import { verifyEs256 } from "./webCrypto";

export interface VerifyCallTokenOptions {
  readonly token: string;
  readonly audience: string;
  readonly issuer: string;
  readonly keyring: Keyring;
  readonly appId?: string | undefined;
}

const BEARER_PREFIX = /^Bearer\s+(\S+)$/iu;
const SEGMENT = /^[A-Za-z0-9_-]+$/u;
const AGENT_ACTOR_PREFIX = "agent:";

const ClaimIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));
const NumericDateSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

const HeaderSchema = Schema.parseJson(
  Schema.Struct({ alg: Schema.String, typ: Schema.String, kid: Schema.String }),
);

const ClaimsSchema = Schema.parseJson(
  Schema.Struct({
    iss: Schema.String,
    aud: Schema.String,
    iat: NumericDateSchema,
    exp: NumericDateSchema,
    jti: ClaimIdSchema,
    sub: ClaimIdSchema,
    rei_install: ClaimIdSchema,
    rei_app: ClaimIdSchema,
    rei_workspace: ClaimIdSchema,
    scope: Schema.String,
    act: Schema.optional(Schema.Struct({ sub: Schema.String })),
  }),
);

type Claims = typeof ClaimsSchema.Type;

export const bearerOf = (request: Request) =>
  Option.fromNullable(request.headers.get("authorization")).pipe(
    Option.flatMapNullable((header) => BEARER_PREFIX.exec(header)?.[1]),
  );

const decodeSegment = <A>(schema: Schema.Schema<A, string>, segment: string) =>
  Either.flatMap(Encoding.decodeBase64UrlString(segment), (text) =>
    Schema.decodeUnknownEither(schema)(text),
  );

const claimsFailure = (claims: Claims, options: VerifyCallTokenOptions, nowMs: number) => {
  if (claims.iss !== options.issuer) return Option.some("IssuerMismatch" as const);
  if (claims.aud !== options.audience) return Option.some("AudienceMismatch" as const);
  if (options.appId !== undefined && claims.rei_app !== options.appId)
    return Option.some("AppMismatch" as const);
  if (claims.exp - claims.iat > Duration.toSeconds(CALL_TOKEN_MAX_LIFETIME))
    return Option.some("InvalidClaims" as const);
  if (nowMs >= claims.exp * 1000 + Duration.toMillis(TOKEN_CLOCK_SKEW))
    return Option.some("Expired" as const);
  if (claims.iat * 1000 > nowMs + Duration.toMillis(TOKEN_CLOCK_SKEW))
    return Option.some("NotYetValid" as const);

  return Option.none();
};

const authInfoOf = (token: string, claims: Claims): ReintersectAuthInfo => ({
  token,
  clientId: REINTERSECT_TOKEN_CLIENT_ID,
  scopes: Array.filter(claims.scope.split(" "), String.isNonEmpty),
  expiresAt: claims.exp,
  resource: new URL(claims.aud),
  extra: {
    reintersect: {
      memberId: claims.sub,
      workspaceId: claims.rei_workspace,
      installId: claims.rei_install,
      appId: claims.rei_app,
      tokenId: claims.jti,
      ...Option.match(
        Option.filter(Option.fromNullable(claims.act?.sub), (sub) =>
          sub.startsWith(AGENT_ACTOR_PREFIX),
        ),
        {
          onNone: () => ({}),
          onSome: (sub) => ({ agentConversationId: sub.slice(AGENT_ACTOR_PREFIX.length) }),
        },
      ),
    },
  },
});

export const verifyCallToken = Effect.fn("ReintersectMcp.verifyCallToken")(function* (
  options: VerifyCallTokenOptions,
) {
  const segments = options.token.split(".");

  if (segments.length !== 3 || !Array.every(segments, (segment) => SEGMENT.test(segment)))
    return yield* tokenInvalid("Malformed");

  const [header, payload, signature] = segments;
  const decoded = yield* decodeSegment(HeaderSchema, header).pipe(
    Either.mapLeft(() => tokenInvalid("Malformed")),
  );

  if (decoded.alg !== "ES256") return yield* tokenInvalid("UnsupportedAlgorithm");
  if (decoded.typ !== REINTERSECT_CALL_TOKEN_TYPE) return yield* tokenInvalid("WrongType");

  const key = yield* options.keyring.find(options.issuer, decoded.kid);
  const signatureBytes = yield* Encoding.decodeBase64Url(signature).pipe(
    Either.mapLeft(() => tokenInvalid("SignatureMismatch")),
    Either.map((bytes) => new Uint8Array(bytes)),
    Either.filterOrLeft(
      (bytes) => bytes.length === ES256_SIGNATURE_BYTES,
      () => tokenInvalid("SignatureMismatch"),
    ),
  );
  const verified = yield* verifyEs256(key, signatureBytes, `${header}.${payload}`);

  if (!verified) return yield* tokenInvalid("SignatureMismatch");

  const claims = yield* decodeSegment(ClaimsSchema, payload).pipe(
    Either.mapLeft(() => tokenInvalid("InvalidClaims")),
  );
  const failure = claimsFailure(claims, options, yield* Clock.currentTimeMillis);

  if (Option.isSome(failure)) return yield* tokenInvalid(failure.value);

  return authInfoOf(options.token, claims);
});
