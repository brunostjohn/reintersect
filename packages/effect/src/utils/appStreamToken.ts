import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Config, Effect, Redacted } from "effect";

export const APP_STREAM_TOKEN_VERSION = "app-stream-v1";

export const AppStreamSigningSecret = Config.redacted("APP_STREAM_SIGNING_SECRET");

export const newAppStreamNonce = Effect.sync(() => randomBytes(24).toString("base64url"));

export interface AppStreamTokenOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly streamId: string;
  readonly nonce: string;
}

export const appStreamToken = ({ secret, streamId, nonce }: AppStreamTokenOptions) =>
  createHmac("sha256", Redacted.value(secret))
    .update(`${APP_STREAM_TOKEN_VERSION}:${streamId}:${nonce}`)
    .digest("base64url");

export interface VerifyAppStreamTokenOptions extends AppStreamTokenOptions {
  readonly token: string;
}

export const verifyAppStreamToken = ({
  secret,
  streamId,
  nonce,
  token,
}: VerifyAppStreamTokenOptions) => {
  const expected = Buffer.from(appStreamToken({ secret, streamId, nonce }));
  const actual = Buffer.from(token);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const appStreamHookPath = (streamId: string, token: string) =>
  `/hooks/${encodeURIComponent(streamId)}/${encodeURIComponent(token)}`;
