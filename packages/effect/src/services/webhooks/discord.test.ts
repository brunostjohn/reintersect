import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Encoding, Exit, Redacted, TestClock } from "effect";
import { DiscordInteractionVerifier } from "#services/webhooks/discord";

const NOW_MS = Date.parse("2026-10-04T12:00:00.000Z");
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const STALE_TIMESTAMP = String(Math.floor(NOW_MS / 1000) - 301);
const ED25519 = { name: "Ed25519" } as const;

const PING = { id: "I0", application_id: "app-1", type: 1, token: "ping-token", version: 1 };

const COMMAND = {
  id: "I1",
  application_id: "app-1",
  type: 2,
  token: "interaction-token",
  version: 1,
  guild_id: "G1",
  channel_id: "T1",
  channel: { id: "T1", type: 11, name: "Follow-up", parent_id: "C1" },
  app_permissions: "1024",
  member: {
    user: { id: "U1", username: "ada", global_name: null, avatar: null },
    nick: null,
    roles: ["R1"],
    permissions: "8",
  },
  data: {
    id: "CMD1",
    name: "reintersect",
    type: 1,
    options: [
      {
        name: "connect",
        type: 1,
        options: [{ name: "channel", type: 7, value: "C2" }],
      },
    ],
    resolved: {
      channels: { C2: { id: "C2", type: 0, name: "support", app_permissions: "536871936" } },
    },
  },
};

const COMPONENT = {
  id: "I2",
  application_id: "app-1",
  type: 3,
  token: "component-token",
  guild_id: "G1",
  channel_id: "C1",
  member: { user: { id: "U1", username: "ada" }, permissions: "1024" },
  message: { id: "M1", channel_id: "C1", content: "Connect this channel?" },
  data: { custom_id: "connect:confirm", component_type: 2 },
};

const generateKeys = Effect.promise(() =>
  crypto.subtle.generateKey(ED25519, true, ["sign", "verify"]),
);

const publicKeyHex = (keys: CryptoKeyPair) =>
  Effect.promise(() => crypto.subtle.exportKey("raw", keys.publicKey)).pipe(
    Effect.map((raw) => Encoding.encodeHex(new Uint8Array(raw))),
  );

interface SignOptions {
  readonly keys: CryptoKeyPair;
  readonly body: string;
  readonly timestamp?: string;
}

const signedHeaders = ({ keys, body, timestamp = TIMESTAMP }: SignOptions) =>
  Effect.promise(() =>
    crypto.subtle.sign(ED25519, keys.privateKey, new TextEncoder().encode(`${timestamp}${body}`)),
  ).pipe(
    Effect.map((signature) => ({
      "x-signature-ed25519": Encoding.encodeHex(new Uint8Array(signature)),
      "x-signature-timestamp": timestamp,
    })),
  );

interface VerifyOptions {
  readonly publicKey: string;
  readonly body: string;
  readonly headers: Record<string, string>;
}

const verifyWith = ({ publicKey, body, headers }: VerifyOptions) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* DiscordInteractionVerifier.verify(
      HttpServerRequest.fromWeb(
        new Request("https://api.reintersect.test/connect/discord/interactions", {
          method: "POST",
          headers,
          body,
        }),
      ),
    );
  }).pipe(
    Effect.provide(DiscordInteractionVerifier.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["DISCORD_CONNECT_PUBLIC_KEY", publicKey]])),
    ),
  );

const verifySigned = (payload: unknown, timestamp = TIMESTAMP) =>
  Effect.gen(function* () {
    const keys = yield* generateKeys;

    const body = JSON.stringify(payload);
    const publicKey = yield* publicKeyHex(keys);
    const headers = yield* signedHeaders({ keys, body, timestamp });

    return yield* verifyWith({ publicKey, body, headers });
  });

describe("DiscordInteractionVerifier", () => {
  it.effect("accepts a signed ping", () =>
    Effect.gen(function* () {
      const interaction = yield* verifySigned(PING);

      expect(interaction).toEqual({ type: 1 });
    }),
  );

  it.effect("decodes a signed slash command with its subcommand and resolved channel", () =>
    Effect.gen(function* () {
      const interaction = yield* verifySigned(COMMAND);

      expect(interaction).toMatchObject({
        type: 2,
        id: "I1",
        application_id: "app-1",
        guild_id: "G1",
        channel_id: "T1",
        channel: { id: "T1", type: 11, parent_id: "C1" },
        app_permissions: "1024",
        member: { user: { id: "U1", username: "ada" }, permissions: "8", roles: ["R1"] },
        data: {
          name: "reintersect",
          options: [
            { name: "connect", type: 1, options: [{ name: "channel", type: 7, value: "C2" }] },
          ],
          resolved: {
            channels: { C2: { id: "C2", type: 0, app_permissions: "536871936" } },
          },
        },
      });
      expect(interaction.type === 2 ? Redacted.value(interaction.token) : "").toBe(
        "interaction-token",
      );
      expect(JSON.stringify(interaction)).not.toContain("interaction-token");
      expect(interaction).not.toHaveProperty("member.user.global_name");
      expect(interaction).not.toHaveProperty("version");
    }),
  );

  it.effect("decodes a signed button press with defaults for absent lists", () =>
    Effect.gen(function* () {
      const interaction = yield* verifySigned(COMPONENT);

      expect(interaction).toMatchObject({
        type: 3,
        guild_id: "G1",
        member: { user: { id: "U1" }, permissions: "1024", roles: [] },
        message: { id: "M1", channel_id: "C1" },
        data: { custom_id: "connect:confirm", component_type: 2, values: [] },
      });
    }),
  );

  it.effect("rejects a body signed with another key", () =>
    Effect.gen(function* () {
      const keys = yield* generateKeys;
      const otherKeys = yield* generateKeys;

      const body = JSON.stringify(PING);
      const publicKey = yield* publicKeyHex(keys);
      const headers = yield* signedHeaders({ keys: otherKeys, body });
      const exit = yield* Effect.exit(verifyWith({ publicKey, body, headers }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(exit.toString()).toContain("SignatureMismatch");
    }),
  );

  it.effect("rejects a body or timestamp changed after signing", () =>
    Effect.gen(function* () {
      const keys = yield* generateKeys;

      const body = JSON.stringify(COMMAND);
      const publicKey = yield* publicKeyHex(keys);
      const headers = yield* signedHeaders({ keys, body });
      const tampered = yield* Effect.exit(
        verifyWith({ publicKey, body: JSON.stringify({ ...COMMAND, guild_id: "G2" }), headers }),
      );
      const replayed = yield* Effect.exit(
        verifyWith({
          publicKey,
          body,
          headers: { ...headers, "x-signature-timestamp": String(Number(TIMESTAMP) + 1) },
        }),
      );

      expect(tampered.toString()).toContain("SignatureMismatch");
      expect(replayed.toString()).toContain("SignatureMismatch");
    }),
  );

  it.effect("rejects a signature that is not hex or has the wrong length", () =>
    Effect.gen(function* () {
      const keys = yield* generateKeys;

      const body = JSON.stringify(PING);
      const publicKey = yield* publicKeyHex(keys);
      const headers = yield* signedHeaders({ keys, body });
      const notHex = yield* Effect.exit(
        verifyWith({ publicKey, body, headers: { ...headers, "x-signature-ed25519": "zz" } }),
      );
      const short = yield* Effect.exit(
        verifyWith({ publicKey, body, headers: { ...headers, "x-signature-ed25519": "abcd" } }),
      );

      expect(notHex.toString()).toContain("SignatureMismatch");
      expect(short.toString()).toContain("SignatureMismatch");
    }),
  );

  it.effect("rejects a timestamp older than five minutes or not a number", () =>
    Effect.gen(function* () {
      const stale = yield* Effect.exit(verifySigned(PING, STALE_TIMESTAMP));
      const malformed = yield* Effect.exit(verifySigned(PING, "yesterday"));

      expect(stale.toString()).toContain("WebhookSignatureError");
      expect(stale.toString()).toContain("stale");
      expect(malformed.toString()).toContain("TimestampNotAnInteger");
    }),
  );

  it.effect("rejects a delivery without signature headers", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        verifyWith({ publicKey: "ab".repeat(32), body: JSON.stringify(PING), headers: {} }),
      );

      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(exit.toString()).toContain("MissingSignatureHeaders");
    }),
  );

  it.effect("rejects every delivery when the configured public key is unusable", () =>
    Effect.gen(function* () {
      const keys = yield* generateKeys;

      const body = JSON.stringify(PING);
      const headers = yield* signedHeaders({ keys, body });
      const notHex = yield* Effect.exit(verifyWith({ publicKey: "not-hex", body, headers }));
      const short = yield* Effect.exit(verifyWith({ publicKey: "abcd", body, headers }));

      expect(notHex.toString()).toContain("InvalidPublicKey");
      expect(short.toString()).toContain("WebhookSignatureError");
    }),
  );

  it.effect("fails with a payload error when the signed body is not JSON", () =>
    Effect.gen(function* () {
      const keys = yield* generateKeys;

      const body = "{not json";
      const publicKey = yield* publicKeyHex(keys);
      const headers = yield* signedHeaders({ keys, body });
      const exit = yield* Effect.exit(verifyWith({ publicKey, body, headers }));

      expect(exit.toString()).toContain("WebhookPayloadError");
      expect(exit.toString()).toContain("InvalidJson");
    }),
  );

  it.effect("fails with a payload error for an interaction type it does not model", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(verifySigned({ ...COMMAND, type: 5 }));

      expect(exit.toString()).toContain("WebhookPayloadError");
      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
    }),
  );
});
