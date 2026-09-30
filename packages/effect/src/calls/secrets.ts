import type { GuestCredential } from "./types";
import { Buffer } from "node:buffer";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Effect, Option, pipe } from "effect";

const SECRET_BYTES = 32;
const GUEST_CREDENTIAL_PATTERN = /^([a-z0-9]+)\.([A-Za-z0-9_-]{43})$/;
const HEX_PATTERN = /^(?:[0-9a-f]{2})*$/i;

export const generateShareToken = Effect.sync(() =>
  randomBytes(SECRET_BYTES).toString("base64url"),
);

export const generateGuestSecret = Effect.sync(() =>
  randomBytes(SECRET_BYTES).toString("base64url"),
);

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

export const encodeGuestCredential = ({ participantId, secret }: GuestCredential) =>
  `${participantId}.${secret}`;

export const parseGuestCredential = (header: string): Option.Option<GuestCredential> =>
  pipe(
    Option.fromNullable(GUEST_CREDENTIAL_PATTERN.exec(header.trim())),
    Option.map(([, participantId, secret]) => ({ participantId, secret })),
  );

export const timingSafeEqualHex = (a: string, b: string) =>
  a.length === b.length &&
  HEX_PATTERN.test(a) &&
  HEX_PATTERN.test(b) &&
  timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
