import { Effect } from "effect";
import { tokenInvalid } from "./errors";

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const ES256_SIGNATURE = { name: "ECDSA", hash: "SHA-256" } as const;

export interface Es256PublicJwk {
  readonly kty: "EC";
  readonly crv: "P-256";
  readonly x: string;
  readonly y: string;
}

export type VerificationKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

export const importEs256Key = (jwk: Es256PublicJwk) =>
  Effect.tryPromise({
    try: () => crypto.subtle.importKey("jwk", jwk, ES256, false, ["verify"]),
    catch: () => tokenInvalid("KeysUnavailable"),
  });

export const verifyEs256 = (
  key: VerificationKey,
  signature: Uint8Array<ArrayBuffer>,
  data: string,
) =>
  Effect.tryPromise({
    try: () =>
      crypto.subtle.verify(ES256_SIGNATURE, key, signature, new TextEncoder().encode(data)),
    catch: () => tokenInvalid("SignatureMismatch"),
  });
