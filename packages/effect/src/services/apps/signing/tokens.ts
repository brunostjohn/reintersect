import type { AppTokenFailure, AppTokenKind } from "./errors";
import type { AppInstallTokenSubject, AppJwtKey } from "./types";
import { Array, Clock, Duration, Effect, Either, Option, Schema, String } from "effect";
import { APP_TOKEN_CLOCK_SKEW, APP_TOKEN_TYPES } from "./constants";
import { AppTokenInvalidError } from "./errors";
import { signEs256Jws } from "./es256";
import { verifyJws } from "./jws";
import { randomBase64Url } from "./keys";

interface RegisteredClaims {
  readonly iss: string;
  readonly aud: string;
  readonly iat: number;
  readonly exp: number;
}

interface MintTokenOptions {
  readonly key: AppJwtKey;
  readonly kind: AppTokenKind;
  readonly issuer: string;
  readonly audience: string;
  readonly ttl: Duration.Duration;
  readonly claims: Readonly<Record<string, unknown>>;
}

interface ReadTokenOptions<A extends RegisteredClaims, I> {
  readonly keys: ReadonlyArray<AppJwtKey>;
  readonly kind: AppTokenKind;
  readonly issuer: string;
  readonly audience: string;
  readonly ttl: Duration.Duration;
  readonly token: string;
  readonly schema: Schema.Schema<A, I>;
}

interface RegisteredClaimsCheckOptions {
  readonly claims: RegisteredClaims;
  readonly issuer: string;
  readonly audience: string;
  readonly ttl: Duration.Duration;
  readonly nowMs: number;
}

const TOKEN_ID_BYTES = 16;

const ClaimIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));
const NumericDateSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

const registeredFields = {
  iss: Schema.String,
  aud: Schema.String,
  iat: NumericDateSchema,
  exp: NumericDateSchema,
  jti: ClaimIdSchema,
};

const installFields = {
  rei_install: ClaimIdSchema,
  rei_app: ClaimIdSchema,
  rei_workspace: ClaimIdSchema,
  scope: Schema.String,
};

export const AppCallClaimsSchema = Schema.Struct({
  ...registeredFields,
  ...installFields,
  sub: ClaimIdSchema,
  act: Schema.optional(Schema.Struct({ sub: Schema.String })),
});

export const AppInstallClaimsSchema = Schema.Struct({ ...registeredFields, ...installFields });

export const AppInteractionClaimsSchema = Schema.Struct({
  ...registeredFields,
  ...installFields,
  rei_block: ClaimIdSchema,
  rei_invocation: ClaimIdSchema,
});

export const installClaimsOf = (subject: AppInstallTokenSubject) => ({
  rei_install: subject.installId,
  rei_app: subject.appId,
  rei_workspace: subject.workspaceId,
  scope: Array.join(subject.scopes, " "),
});

export const installSubjectOf = (claims: typeof AppInstallClaimsSchema.Type) => ({
  installId: claims.rei_install,
  appId: claims.rei_app,
  workspaceId: claims.rei_workspace,
  scopes: Array.filter(claims.scope.split(" "), String.isNonEmpty),
  tokenId: claims.jti,
  expiresAt: new Date(claims.exp * 1000),
});

const registeredClaimsFailure = ({
  claims,
  issuer,
  audience,
  ttl,
  nowMs,
}: RegisteredClaimsCheckOptions): Option.Option<AppTokenFailure> => {
  if (claims.iss !== issuer) return Option.some("IssuerMismatch");
  if (claims.aud !== audience) return Option.some("AudienceMismatch");
  if (claims.exp - claims.iat > Duration.toSeconds(ttl)) return Option.some("InvalidClaims");
  if (nowMs >= claims.exp * 1000) return Option.some("Expired");
  if (claims.iat * 1000 > nowMs + Duration.toMillis(APP_TOKEN_CLOCK_SKEW))
    return Option.some("NotYetValid");

  return Option.none();
};

export const mintToken = Effect.fn("appSigning.mintToken")(function* (options: MintTokenOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Duration.toSeconds(options.ttl);
  const token = yield* signEs256Jws({
    key: options.key,
    typ: APP_TOKEN_TYPES[options.kind],
    claims: {
      ...options.claims,
      iss: options.issuer,
      aud: options.audience,
      iat,
      exp,
      jti: randomBase64Url(TOKEN_ID_BYTES),
    },
  });

  return { token, expiresAt: new Date(exp * 1000) };
});

export const readToken = Effect.fn("appSigning.readToken")(function* <
  A extends RegisteredClaims,
  I,
>(options: ReadTokenOptions<A, I>) {
  const invalid = (reason: AppTokenFailure) =>
    new AppTokenInvalidError({ kind: options.kind, reason });

  const payload = yield* verifyJws({
    keys: options.keys,
    kind: options.kind,
    token: options.token,
  });
  const claims = yield* Schema.decodeUnknownEither(Schema.parseJson(options.schema))(payload).pipe(
    Either.mapLeft(() => invalid("InvalidClaims")),
  );
  const nowMs = yield* Clock.currentTimeMillis;
  const failure = registeredClaimsFailure({ ...options, claims, nowMs });

  if (Option.isSome(failure)) return yield* invalid(failure.value);

  return claims;
});
