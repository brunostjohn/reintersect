import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Option, TestClock } from "effect";
import { SlackEventVerifier } from "#services/webhooks/slack";

const SECRET = "slack-connect-signing-secret-fixture";
const NOW_MS = Date.parse("2026-09-28T12:00:00.000Z");
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const STALE_TIMESTAMP = String(Math.floor(NOW_MS / 1000) - 301);

const EVENT_CALLBACK = {
  token: "legacy-verification-token",
  team_id: "T0VENDOR",
  api_app_id: "A0CONNECT",
  type: "event_callback",
  event_id: "Ev0MESSAGE",
  event_time: 1_790_596_800,
  event: {
    type: "message",
    channel: "C0SHARED",
    user: "U0VENDOR",
    text: "Shipped the fix",
    ts: "1790596800.000100",
    channel_type: "channel",
  },
};

const BODY = JSON.stringify(EVENT_CALLBACK);

interface SignatureOptions {
  readonly body: string;
  readonly timestamp: string;
  readonly secret?: string;
}

const signatureFor = ({ body, timestamp, secret = SECRET }: SignatureOptions) =>
  `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex")}`;

const headersFor = (options: SignatureOptions) => ({
  "x-slack-request-timestamp": options.timestamp,
  "x-slack-signature": signatureFor(options),
});

const request = (body: string, headers: Record<string, string>) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/connect/slack/events", {
      method: "POST",
      headers,
      body,
    }),
  );

const parseWith = (body: string, headers: Record<string, string>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* SlackEventVerifier.parse(request(body, headers));
  }).pipe(
    Effect.provide(SlackEventVerifier.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["SLACK_CONNECT_SIGNING_SECRET", SECRET]])),
    ),
  );

const parseFormWith = (body: string, headers: Record<string, string>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* SlackEventVerifier.parseForm(request(body, headers));
  }).pipe(
    Effect.provide(SlackEventVerifier.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["SLACK_CONNECT_SIGNING_SECRET", SECRET]])),
    ),
  );

const COMMAND_BODY = new URLSearchParams({
  team_id: "T0VENDOR",
  channel_id: "C0SHARED",
  user_id: "U0VENDOR",
  command: "/reintersect",
  text: "status now",
  response_url: "https://hooks.slack.com/commands/T0VENDOR/1/abc",
}).toString();

describe("SlackEventVerifier", () => {
  it.effect("accepts and decodes a delivery signed with the configured secret", () =>
    Effect.gen(function* () {
      const { envelope, retry } = yield* parseWith(
        BODY,
        headersFor({ body: BODY, timestamp: TIMESTAMP }),
      );

      expect(envelope.type).toBe("event_callback");
      expect(envelope).toMatchObject({ event: { type: "message", channel: "C0SHARED" } });
      expect(envelope).not.toHaveProperty("token");
      expect(Option.isNone(retry)).toBe(true);
    }),
  );

  it.effect("rejects a delivery signed with a different secret", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        parseWith(BODY, headersFor({ body: BODY, timestamp: TIMESTAMP, secret: "other" })),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(exit.toString()).toContain("SignatureMismatch");
    }),
  );

  it.effect("rejects a body changed after signing", () =>
    Effect.gen(function* () {
      const tampered = JSON.stringify({ ...EVENT_CALLBACK, team_id: "T0OTHER" });

      const exit = yield* Effect.exit(
        parseWith(tampered, headersFor({ body: BODY, timestamp: TIMESTAMP })),
      );

      expect(exit.toString()).toContain("SignatureMismatch");
    }),
  );

  it.effect("rejects a timestamp older than five minutes", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        parseWith(BODY, headersFor({ body: BODY, timestamp: STALE_TIMESTAMP })),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(exit.toString()).toContain("stale");
    }),
  );

  it.effect("rejects a delivery without signature headers", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(parseWith(BODY, {}));

      expect(exit.toString()).toContain("MissingSignatureHeaders");
    }),
  );

  it.effect("fails with a payload error when the signed body is not JSON", () =>
    Effect.gen(function* () {
      const body = "{not json";

      const exit = yield* Effect.exit(parseWith(body, headersFor({ body, timestamp: TIMESTAMP })));

      expect(exit.toString()).toContain("WebhookPayloadError");
      expect(exit.toString()).toContain("InvalidJson");
    }),
  );

  it.effect("fails with a payload error when the signed body is not an envelope", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({ type: "block_actions" });

      const exit = yield* Effect.exit(parseWith(body, headersFor({ body, timestamp: TIMESTAMP })));

      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
    }),
  );

  it.effect("reads Slack retry headers", () =>
    Effect.gen(function* () {
      const { retry } = yield* parseWith(BODY, {
        ...headersFor({ body: BODY, timestamp: TIMESTAMP }),
        "x-slack-retry-num": "2",
        "x-slack-retry-reason": "http_timeout",
      });

      expect(Option.getOrNull(retry)).toEqual({ number: 2, reason: "http_timeout" });
    }),
  );

  it.effect("returns the url verification challenge", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({
        token: "legacy-verification-token",
        challenge: "3eZbrw1aBm2rZgRNFdxV2595E9CY3gmdALWMmHkvFXO7tYXAYM8P",
        type: "url_verification",
      });

      const { envelope } = yield* parseWith(body, headersFor({ body, timestamp: TIMESTAMP }));

      expect(envelope).toEqual({
        type: "url_verification",
        challenge: "3eZbrw1aBm2rZgRNFdxV2595E9CY3gmdALWMmHkvFXO7tYXAYM8P",
        token: "legacy-verification-token",
      });
    }),
  );

  it.effect("verifies a signed form body and returns its fields", () =>
    Effect.gen(function* () {
      const form = yield* parseFormWith(
        COMMAND_BODY,
        headersFor({ body: COMMAND_BODY, timestamp: TIMESTAMP }),
      );

      expect(form).toStrictEqual({
        team_id: "T0VENDOR",
        channel_id: "C0SHARED",
        user_id: "U0VENDOR",
        command: "/reintersect",
        text: "status now",
        response_url: "https://hooks.slack.com/commands/T0VENDOR/1/abc",
      });
    }),
  );

  it.effect("rejects a form body signed with another secret or too long ago", () =>
    Effect.gen(function* () {
      const forged = yield* Effect.exit(
        parseFormWith(
          COMMAND_BODY,
          headersFor({ body: COMMAND_BODY, timestamp: TIMESTAMP, secret: "other" }),
        ),
      );
      const stale = yield* Effect.exit(
        parseFormWith(COMMAND_BODY, headersFor({ body: COMMAND_BODY, timestamp: STALE_TIMESTAMP })),
      );

      expect(forged.toString()).toContain("SignatureMismatch");
      expect(stale.toString()).toContain("stale");
    }),
  );
});
