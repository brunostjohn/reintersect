import { PreviewRedirectOrigin, PreviewTarget } from "@reintersect/effect/previewUrls";
import { Effect, Either, Encoding, Option, Schema } from "effect";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VIEWER_KEY_BYTES = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PreviewGrant = Schema.Struct({
  v: Schema.Literal(1),
  host: Schema.String,
  exp: Schema.Int,
  sth: Schema.String,
  target: PreviewTarget,
  redirectOrigins: Schema.Array(PreviewRedirectOrigin),
});
export type PreviewGrant = typeof PreviewGrant.Type;

const PreviewGrantJson = Schema.parseJson(PreviewGrant);

export interface PreviewGrantKeys {
  readonly seal: CryptoKey;
  readonly viewer: CryptoKey;
}

interface OpenGrantOptions {
  readonly keys: PreviewGrantKeys;
  readonly value: string;
  readonly host: string;
}

const hkdf = (info: string) => ({
  name: "HKDF",
  hash: "SHA-256",
  salt: encoder.encode("reintersect-preview"),
  info: encoder.encode(info),
});

const additionalData = (host: string) => encoder.encode(`v1|${host}`);

export const grantKeys = Effect.fn("preview.grant.keys")(function* (serviceSecret: string) {
  const material = yield* Effect.promise(() =>
    crypto.subtle.importKey("raw", encoder.encode(serviceSecret), "HKDF", false, ["deriveKey"]),
  );

  return yield* Effect.all({
    seal: Effect.promise(() =>
      crypto.subtle.deriveKey(
        hkdf("preview-grant-v1"),
        material,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      ),
    ),
    viewer: Effect.promise(() =>
      crypto.subtle.deriveKey(
        hkdf("preview-viewer-v1"),
        material,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      ),
    ),
  });
});

export const sealGrant = Effect.fn("preview.grant.seal")(function* (
  keys: PreviewGrantKeys,
  grant: PreviewGrant,
) {
  const plaintext = yield* Schema.encode(PreviewGrantJson)(grant).pipe(Effect.orDie);

  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = yield* Effect.promise(() =>
    crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: additionalData(grant.host) },
      keys.seal,
      encoder.encode(plaintext),
    ),
  );

  return Encoding.encodeBase64Url(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]));
});

export const openGrant = Effect.fn("preview.grant.open")(function* ({
  keys,
  value,
  host,
}: OpenGrantOptions) {
  const sealed = Encoding.decodeBase64Url(value).pipe(
    Either.getRight,
    Option.filter((bytes) => bytes.length > IV_BYTES + TAG_BYTES),
  );

  if (Option.isNone(sealed)) return Option.none<PreviewGrant>();

  const plaintext = yield* Effect.tryPromise(() =>
    crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: sealed.value.subarray(0, IV_BYTES),
        additionalData: additionalData(host),
      },
      keys.seal,
      sealed.value.subarray(IV_BYTES),
    ),
  ).pipe(Effect.option);

  return plaintext.pipe(
    Option.flatMap((bytes) =>
      Schema.decodeUnknownOption(PreviewGrantJson, { onExcessProperty: "error" })(
        decoder.decode(bytes),
      ),
    ),
    Option.filter((grant) => grant.host === host),
  );
});

export const sessionHash = (token: string) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", encoder.encode(token))).pipe(
    Effect.map((digest) => Encoding.encodeBase64Url(new Uint8Array(digest))),
  );

interface ViewerKeyOptions {
  readonly keys: PreviewGrantKeys;
  readonly host: string;
  readonly sth: string;
}

export const viewerKey = ({ keys, host, sth }: ViewerKeyOptions) =>
  Effect.promise(() =>
    crypto.subtle.sign("HMAC", keys.viewer, encoder.encode(`${host}|${sth}`)),
  ).pipe(
    Effect.map((signature) =>
      Encoding.encodeBase64Url(new Uint8Array(signature, 0, VIEWER_KEY_BYTES)),
    ),
  );
