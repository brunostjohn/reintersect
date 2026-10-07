import { createPrivateKey, createPublicKey, sign } from "node:crypto";

export const E2E_DISCORD_CONNECT_PUBLIC_KEY =
  "8f41dae06e9933f3961ec2116f958c91d13f76890910ecce5eb4717108c0099b";

const E2E_DISCORD_CONNECT_SIGNING_SEED =
  "084e07023b493066c8ef96cd54ca6793c23f1f0f5e5ca80948e5dabfca19a8b2";

const PKCS8_ED25519_PREFIX = "302e020100300506032b657004220420";

const SIGNING_KEY = createPrivateKey({
  key: Buffer.from(`${PKCS8_ED25519_PREFIX}${E2E_DISCORD_CONNECT_SIGNING_SEED}`, "hex"),
  format: "der",
  type: "pkcs8",
});

export const signingPublicKeyHex = () =>
  createPublicKey(SIGNING_KEY)
    .export({ format: "der", type: "spki" })
    .subarray(-32)
    .toString("hex");

export interface SignedDiscordInteraction {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
}

export const signDiscordInteraction = (payload: unknown, nowMs = Date.now()) => {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(nowMs / 1000));
  const signature = sign(null, Buffer.from(`${timestamp}${body}`), SIGNING_KEY).toString("hex");

  return {
    body,
    headers: {
      "content-type": "application/json",
      "x-signature-ed25519": signature,
      "x-signature-timestamp": timestamp,
    },
  } satisfies SignedDiscordInteraction;
};
