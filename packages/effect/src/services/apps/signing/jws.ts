import type { AppTokenFailure, AppTokenKind } from "./errors";
import type { AppJwtKey } from "./types";
import { Array, Effect, Either, Schema } from "effect";
import { APP_TOKEN_TYPES } from "./constants";
import { AppTokenInvalidError } from "./errors";
import { decodeJwtSegment, ES256_SIGNATURE_ALGORITHM, jwtSegmentsOf } from "./es256";

interface VerifyJwsOptions {
  readonly keys: ReadonlyArray<AppJwtKey>;
  readonly kind: AppTokenKind;
  readonly token: string;
}

const ES256_SIGNATURE_BYTES = 64;

const JwsHeaderSchema = Schema.parseJson(
  Schema.Struct({ alg: Schema.String, typ: Schema.String, kid: Schema.String }),
);

export const verifyJws = Effect.fn("appSigning.verifyJws")(function* (options: VerifyJwsOptions) {
  const invalid = (reason: AppTokenFailure) =>
    new AppTokenInvalidError({ kind: options.kind, reason });
  const segments = yield* jwtSegmentsOf(options.token).pipe(
    Either.fromOption(() => invalid("Malformed")),
  );
  const header = yield* Schema.decodeUnknownEither(JwsHeaderSchema)(
    decodeJwtSegment(segments.header),
  ).pipe(Either.mapLeft(() => invalid("Malformed")));

  if (header.alg !== "ES256") return yield* invalid("UnsupportedAlgorithm");
  if (header.typ !== APP_TOKEN_TYPES[options.kind]) return yield* invalid("WrongType");

  const key = yield* Array.findFirst(
    options.keys,
    (candidate) => candidate.kid === header.kid,
  ).pipe(Either.fromOption(() => invalid("UnknownKey")));
  const signature = new Uint8Array(Buffer.from(segments.signature, "base64url"));

  if (signature.length !== ES256_SIGNATURE_BYTES) return yield* invalid("SignatureMismatch");

  const verified = yield* Effect.promise(() =>
    crypto.subtle.verify(
      ES256_SIGNATURE_ALGORITHM,
      key.publicKey,
      signature,
      new TextEncoder().encode(`${segments.header}.${segments.payload}`),
    ),
  );

  if (!verified) return yield* invalid("SignatureMismatch");

  return decodeJwtSegment(segments.payload);
});
