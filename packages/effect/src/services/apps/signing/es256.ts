import { Array, Effect, Either, Option, Schema } from "effect";

interface SignEs256JwsOptions {
  readonly key: { readonly kid: string; readonly privateKey: CryptoKey };
  readonly typ: string;
  readonly claims: Readonly<Record<string, unknown>>;
}

export const ES256_KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
export const ES256_SIGNATURE_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;

const SEGMENT_PATTERN = /^[A-Za-z0-9_-]+$/;

const Base64UrlSchema = Schema.String.pipe(Schema.pattern(SEGMENT_PATTERN));

const Es256PrivateJwkJson = Schema.parseJson(
  Schema.Struct({
    kty: Schema.Literal("EC"),
    crv: Schema.Literal("P-256"),
    alg: Schema.Literal("ES256"),
    use: Schema.Literal("sig"),
    kid: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
    x: Base64UrlSchema,
    y: Base64UrlSchema,
    d: Base64UrlSchema,
  }),
);

class Es256KeyMalformedError extends Schema.TaggedError<Es256KeyMalformedError>()(
  "Es256KeyMalformedError",
  {},
) {}

const encodeSegment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export const decodeJwtSegment = (segment: string) =>
  Buffer.from(segment, "base64url").toString("utf8");

export const jwtSegmentsOf = (token: string) =>
  Option.liftPredicate(
    token.split("."),
    (segments) =>
      segments.length === 3 && Array.every(segments, (segment) => SEGMENT_PATTERN.test(segment)),
  ).pipe(Option.map(([header, payload, signature]) => ({ header, payload, signature })));

export const importEs256Key = Effect.fn("appSigning.importEs256Key")(function* (encoded: string) {
  const malformed = new Es256KeyMalformedError();
  const jwk = yield* Schema.decodeUnknownEither(Es256PrivateJwkJson)(encoded).pipe(
    Either.mapLeft(() => malformed),
  );

  const publicJwk = {
    kty: jwk.kty,
    crv: jwk.crv,
    alg: jwk.alg,
    use: jwk.use,
    kid: jwk.kid,
    x: jwk.x,
    y: jwk.y,
  };
  const privateKey = yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.importKey(
        "jwk",
        { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
        ES256_KEY_ALGORITHM,
        false,
        ["sign"],
      ),
    catch: () => malformed,
  });
  const publicKey = yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.importKey(
        "jwk",
        { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
        ES256_KEY_ALGORITHM,
        false,
        ["verify"],
      ),
    catch: () => malformed,
  });

  return { kid: jwk.kid, privateKey, publicKey, publicJwk };
});

export const signEs256Jws = Effect.fn("appSigning.signEs256Jws")(function* ({
  key,
  typ,
  claims,
}: SignEs256JwsOptions) {
  const header = encodeSegment({ alg: "ES256", typ, kid: key.kid });
  const signingInput = `${header}.${encodeSegment(claims)}`;
  const signature = yield* Effect.promise(() =>
    crypto.subtle.sign(
      ES256_SIGNATURE_ALGORITHM,
      key.privateKey,
      new TextEncoder().encode(signingInput),
    ),
  );

  return `${signingInput}.${Buffer.from(signature).toString("base64url")}`;
});
