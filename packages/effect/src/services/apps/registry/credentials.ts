import type { AppClientSecretCheck } from "./types";
import { randomBytes } from "node:crypto";
import { Effect, Redacted } from "effect";
import { constantTimeEquals } from "#utils/constantTimeEquals";
import { hashSecret } from "#utils/hashSecret";
import { APP_CLIENT_ID_PREFIX, APP_CLIENT_SECRET_PREFIX } from "./constants";

const CLIENT_ID_BYTES = 16;
const CLIENT_SECRET_BYTES = 32;

export const generateAppClientId = Effect.sync(
  () => `${APP_CLIENT_ID_PREFIX}${randomBytes(CLIENT_ID_BYTES).toString("base64url")}`,
);

export const generateAppClientSecret = Effect.sync(() =>
  Redacted.make(
    `${APP_CLIENT_SECRET_PREFIX}${randomBytes(CLIENT_SECRET_BYTES).toString("base64url")}`,
  ),
);

export const hashAppClientSecret = (secret: Redacted.Redacted<string>) =>
  hashSecret(Redacted.value(secret));

export const appClientSecretMatches = ({ secret, hash }: AppClientSecretCheck) =>
  constantTimeEquals(Buffer.from(hashAppClientSecret(secret), "hex"), Buffer.from(hash, "hex"));
