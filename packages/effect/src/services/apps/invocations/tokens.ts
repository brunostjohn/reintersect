import type { MintedAppInvocationToken } from "./types";
import { createHash, randomBytes } from "node:crypto";
import { Effect } from "effect";

const TOKEN_PREFIX = "reiinv_";

export const hashAppInvocationToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const mintAppInvocationToken = Effect.sync((): MintedAppInvocationToken => {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;

  return { token, tokenHash: hashAppInvocationToken(token) };
});
