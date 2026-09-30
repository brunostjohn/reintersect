import { createHash } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit } from "effect";
import { AccessToken, TokenVerifier } from "livekit-server-sdk";
import { LiveKit } from "#services/livekit/index";

const API_KEY = "APIlivekittest";
const API_SECRET = "livekit-test-secret-that-is-long-enough";

const TestConfig = ConfigProvider.fromMap(
  new Map([
    ["LIVEKIT_URL", "wss://reintersect-test.livekit.cloud"],
    ["LIVEKIT_API_KEY", API_KEY],
    ["LIVEKIT_API_SECRET", API_SECRET],
  ]),
);

const BODY = JSON.stringify({
  event: "track_published",
  id: "EV_track",
  createdAt: "1758620000",
  room: { sid: "RM_room", name: "conversation-1" },
  participant: {
    sid: "PA_member",
    identity: "user-1",
    name: "Ada",
    kind: "STANDARD",
    attributes: { role: "member" },
    joinedAt: "1758620000",
  },
  track: { sid: "TR_audio", type: "AUDIO", source: "MICROPHONE" },
});

const signBody = (body: string) =>
  Effect.promise(() => {
    const token = new AccessToken(API_KEY, API_SECRET);
    token.sha256 = createHash("sha256").update(body).digest("base64");

    return token.toJwt();
  });

const request = (body: string, headers: Record<string, string>) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/calls/livekit/webhook", {
      method: "POST",
      headers: { "content-type": "application/webhook+json", ...headers },
      body,
    }),
  );

const verifyWith = (body: string, headers: Record<string, string>) =>
  LiveKit.verifyWebhook.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request(body, headers)),
    Effect.provide(LiveKit.Default),
    Effect.withConfigProvider(TestConfig),
  );

describe("LiveKit.verifyWebhook", () => {
  it.effect("decodes a delivery signed with the configured key", () =>
    Effect.gen(function* () {
      const authorization = yield* signBody(BODY);

      const event = yield* verifyWith(BODY, { authorization });

      expect(event.event).toBe("track_published");
      expect(event.room?.name).toBe("conversation-1");
      expect(event.participant?.identity).toBe("user-1");
      expect(event.participant?.kind).toBe(0);
      expect(event.participant?.attributes).toStrictEqual({ role: "member" });
      expect(event.track).toMatchObject({ sid: "TR_audio", type: 0, source: 2 });
    }),
  );

  it.effect("rejects a body that was changed after signing", () =>
    Effect.gen(function* () {
      const authorization = yield* signBody(BODY);

      const exit = yield* Effect.exit(
        verifyWith(BODY.replace("user-1", "user-2"), { authorization }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("SignatureVerificationFailed");
    }),
  );

  it.effect("rejects a delivery without an authorization header", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(verifyWith(BODY, {}));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("MissingAuthorizationHeader");
    }),
  );

  it.effect("rejects a signed event outside the supported event names", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({ event: "room_updated", id: "EV_1", createdAt: "1" });
      const authorization = yield* signBody(body);

      const exit = yield* Effect.exit(verifyWith(body, { authorization }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
    }),
  );
});

describe("LiveKit.mintToken", () => {
  it.effect("grants join, subscribe and optional publish without admin or data rights", () =>
    Effect.gen(function* () {
      const token = yield* LiveKit.mintToken({
        identity: "user-1",
        name: "Ada",
        room: "conversation-1",
        canPublish: true,
        ttlSeconds: 600,
        attributes: { role: "member" },
      }).pipe(Effect.provide(LiveKit.Default), Effect.withConfigProvider(TestConfig));

      const claims = yield* Effect.promise(() =>
        new TokenVerifier(API_KEY, API_SECRET).verify(token),
      );

      expect(claims.sub).toBe("user-1");
      expect(claims.attributes).toStrictEqual({ role: "member" });
      expect(claims.video).toStrictEqual({
        roomJoin: true,
        room: "conversation-1",
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canUpdateOwnMetadata: false,
      });
      expect(claims.kind).toBe("standard");
    }),
  );

  it.effect("mints an agent token that may publish data but not media", () =>
    Effect.gen(function* () {
      const token = yield* LiveKit.mintToken({
        identity: "agent:call-1",
        name: "Reintersect",
        room: "call_call-1",
        canPublish: false,
        canPublishData: true,
        kind: "agent",
        ttlSeconds: 3600,
        attributes: { role: "listener" },
      }).pipe(Effect.provide(LiveKit.Default), Effect.withConfigProvider(TestConfig));

      const claims = yield* Effect.promise(() =>
        new TokenVerifier(API_KEY, API_SECRET).verify(token),
      );

      expect(claims.sub).toBe("agent:call-1");
      expect(claims.kind).toBe("agent");
      expect(claims.attributes).toStrictEqual({ role: "listener" });
      expect(claims.video).toStrictEqual({
        roomJoin: true,
        room: "call_call-1",
        canPublish: false,
        canSubscribe: true,
        canPublishData: true,
        canUpdateOwnMetadata: false,
      });
    }),
  );

  it.effect("lets a participant update their own attributes when asked", () =>
    Effect.gen(function* () {
      const token = yield* LiveKit.mintToken({
        identity: "member:member-1",
        name: "Ada",
        room: "call_call-1",
        canPublish: true,
        canUpdateOwnMetadata: true,
        ttlSeconds: 600,
      }).pipe(Effect.provide(LiveKit.Default), Effect.withConfigProvider(TestConfig));

      const claims = yield* Effect.promise(() =>
        new TokenVerifier(API_KEY, API_SECRET).verify(token),
      );

      expect(claims.video?.canUpdateOwnMetadata).toBe(true);
    }),
  );
});
