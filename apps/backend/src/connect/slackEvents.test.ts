import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SlackEventVerifier } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { chooseChannel } from "./slackChannels";
import { handleSlackEvent } from "./slackEvents";
import {
  EncryptionTestLayer,
  installSlackFromInvite,
  makeSlackFake,
  SLACK_GRANT,
  seedSlackInvite,
} from "./slackTestFixtures";

const SECRET = "slack-connect-signing-secret-fixture";
const NOW_MS = Date.parse("2026-09-28T12:00:00.000Z");
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const CHANNEL = "C0GENERAL";
const POST_TS = "1790596800.000100";
const REPLY_TS = "1790596900.000200";

const VerifierTestLayer = SlackEventVerifier.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["SLACK_CONNECT_SIGNING_SECRET", SECRET]])),
    ),
  ),
);

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  VerifierTestLayer,
);

interface SignedRequestOptions {
  readonly body: string;
  readonly secret?: string;
  readonly retryNumber?: number;
}

const signedRequest = ({ body, secret = SECRET, retryNumber }: SignedRequestOptions) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/connect/slack/events", {
      method: "POST",
      headers: {
        "x-slack-request-timestamp": TIMESTAMP,
        "x-slack-signature": `v0=${createHmac("sha256", secret).update(`v0:${TIMESTAMP}:${body}`).digest("hex")}`,
        ...(retryNumber === undefined
          ? {}
          : { "x-slack-retry-num": String(retryNumber), "x-slack-retry-reason": "http_timeout" }),
      },
      body,
    }),
  );

interface CallbackOptions {
  readonly eventId: string;
  readonly event: Readonly<Record<string, unknown>>;
  readonly teamId?: string;
}

const callback = ({ eventId, event, teamId = SLACK_GRANT.teamId }: CallbackOptions) => ({
  type: "event_callback",
  team_id: teamId,
  api_app_id: SLACK_GRANT.appId,
  event_id: eventId,
  event_time: NOW_MS / 1000,
  event,
});

const send = (payload: unknown, options: Omit<SignedRequestOptions, "body"> = {}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* handleSlackEvent(signedRequest({ body: JSON.stringify(payload), ...options }));
  });

const message = (fields: Readonly<Record<string, unknown>>) => ({
  type: "message",
  channel: CHANNEL,
  user: "U0VENDOR",
  text: "Shipped the fix",
  ts: POST_TS,
  ...fields,
});

const connectSlackChannel = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW_MS);

  const seeded = yield* seedSlackInvite;
  const { nonce } = yield* installSlackFromInvite(seeded.token);

  yield* chooseChannel({ nonce, channelId: CHANNEL });

  const slackPeer = yield* db.teamConnectionPeer.findFirstOrThrow({
    where: { connectionId: seeded.connectionId, kind: "slack" },
  });
  const partner = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: seeded.connectionId,
      kind: "reintersect",
      role: "peer",
      status: "active",
      displayName: "Partner",
    },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: seeded.connectionId,
      kind: "reintersect",
      role: "peer",
      status: "disconnected",
      displayName: "Former partner",
    },
  });

  return {
    hostPeerId: seeded.hostPeerId,
    partnerPeerId: partner.id,
    slackPeerId: slackPeer.id,
    installationId: slackPeer.slackInstallationId ?? "",
  };
});

const storedPayloads = Effect.flatMap(PrismaService, (db) =>
  db.connectSlackEvent.findMany({
    orderBy: { id: "asc" },
    select: { id: true, payload: true },
  }),
);

const deliveriesFor = (externalEventId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findMany({
      where: { externalEventId },
      orderBy: { id: "asc" },
      select: {
        sourcePeerId: true,
        targetPeerId: true,
        op: true,
        objectKind: true,
        sourceRowId: true,
        sourceRootId: true,
      },
    }),
  );

describe("handleSlackEvent", () => {
  it.effect("answers the URL verification challenge", () =>
    Effect.gen(function* () {
      const response = yield* send({ type: "url_verification", challenge: "challenge-1" });

      expect(response).toStrictEqual({ challenge: "challenge-1" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stores a channel message and queues one delivery per live Reintersect peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { hostPeerId, partnerPeerId, slackPeerId, installationId } = yield* connectSlackChannel;

      const response = yield* send(callback({ eventId: "Ev0POST", event: message({}) }));
      const stored = yield* db.connectSlackEvent.findUniqueOrThrow({ where: { id: "Ev0POST" } });

      expect(response).toStrictEqual({ status: "ok" });
      expect(stored).toMatchObject({
        installationId,
        payload: { event_id: "Ev0POST", event: { type: "message", ts: POST_TS } },
      });
      expect(yield* deliveriesFor("Ev0POST")).toStrictEqual(
        [hostPeerId, partnerPeerId].map((targetPeerId) => ({
          sourcePeerId: slackPeerId,
          targetPeerId,
          op: "insert",
          objectKind: "post",
          sourceRowId: POST_TS,
          sourceRootId: POST_TS,
        })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("acknowledges a redelivered event without storing it twice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* connectSlackChannel;

      const payload = callback({ eventId: "Ev0RETRY", event: message({}) });

      yield* send(payload);

      const retried = yield* send(payload, { retryNumber: 1 });

      expect(retried).toStrictEqual({ status: "duplicate" });
      expect(yield* db.connectSlackEvent.count({ where: { id: "Ev0RETRY" } })).toBe(1);
      expect(yield* deliveriesFor("Ev0RETRY")).toHaveLength(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("routes a thread reply as a reply rooted at the thread", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      yield* send(
        callback({ eventId: "Ev0REPLY", event: message({ ts: REPLY_TS, thread_ts: POST_TS }) }),
      );

      expect(yield* deliveriesFor("Ev0REPLY")).toMatchObject([
        { op: "insert", objectKind: "reply", sourceRowId: REPLY_TS, sourceRootId: POST_TS },
        { op: "insert", objectKind: "reply", sourceRowId: REPLY_TS, sourceRootId: POST_TS },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("routes an edit as an update of the inner message", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      yield* send(
        callback({
          eventId: "Ev0EDIT",
          event: message({
            subtype: "message_changed",
            ts: "1790597000.000300",
            user: undefined,
            message: { ts: REPLY_TS, thread_ts: POST_TS, user: "U0VENDOR", text: "Edited" },
          }),
        }),
      );

      expect(yield* deliveriesFor("Ev0EDIT")).toMatchObject([
        { op: "update", objectKind: "reply", sourceRowId: REPLY_TS, sourceRootId: POST_TS },
        { op: "update", objectKind: "reply", sourceRowId: REPLY_TS, sourceRootId: POST_TS },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("routes a deletion as a delete of the deleted ts", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      yield* send(
        callback({
          eventId: "Ev0DELETE",
          event: message({
            subtype: "message_deleted",
            ts: "1790597000.000300",
            user: undefined,
            deleted_ts: POST_TS,
            previous_message: { ts: POST_TS, user: "U0VENDOR", text: "Shipped the fix" },
          }),
        }),
      );

      expect(yield* deliveriesFor("Ev0DELETE")).toMatchObject([
        { op: "delete", objectKind: "post", sourceRowId: POST_TS, sourceRootId: POST_TS },
        { op: "delete", objectKind: "post", sourceRowId: POST_TS, sourceRootId: POST_TS },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps our own echoes for reconciliation and only a dedupe row for other bots", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      yield* send(callback({ eventId: "Ev0BOT", event: message({ bot_id: "B0OTHER" }) }));
      yield* send(
        callback({ eventId: "Ev0ECHO", event: message({ user: SLACK_GRANT.botUserId }) }),
      );
      yield* send(
        callback({
          eventId: "Ev0ECHOAPP",
          event: message({
            subtype: "bot_message",
            user: undefined,
            bot_id: "B0CONNECT",
            app_id: SLACK_GRANT.appId,
          }),
        }),
      );
      yield* send(
        callback({
          eventId: "Ev0ECHOEDIT",
          event: message({
            subtype: "message_changed",
            user: undefined,
            message: { ts: POST_TS, user: SLACK_GRANT.botUserId, bot_id: "B0CONNECT" },
          }),
        }),
      );

      expect(yield* storedPayloads).toMatchObject([
        { id: "Ev0BOT", payload: null },
        { id: "Ev0ECHO", payload: { event: { user: SLACK_GRANT.botUserId } } },
        { id: "Ev0ECHOAPP", payload: { event: { app_id: SLACK_GRANT.appId } } },
        { id: "Ev0ECHOEDIT", payload: { event: { subtype: "message_changed" } } },
      ]);
      expect(yield* deliveriesFor("Ev0BOT")).toStrictEqual([]);
      expect(yield* deliveriesFor("Ev0ECHO")).toStrictEqual([]);
      expect(yield* deliveriesFor("Ev0ECHOAPP")).toStrictEqual([]);
      expect(yield* deliveriesFor("Ev0ECHOEDIT")).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps only the dedupe row for events from channels that are not connected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { installationId } = yield* connectSlackChannel;

      const response = yield* send(
        callback({ eventId: "Ev0ELSEWHERE", event: message({ channel: "C0RANDOM" }) }),
      );

      yield* send(
        callback({
          eventId: "Ev0ECHOELSEWHERE",
          event: message({ channel: "C0RANDOM", user: SLACK_GRANT.botUserId }),
        }),
      );

      const retried = yield* send(
        callback({ eventId: "Ev0ELSEWHERE", event: message({ channel: "C0RANDOM" }) }),
        { retryNumber: 1 },
      );

      expect(response).toStrictEqual({ status: "ok" });
      expect(retried).toStrictEqual({ status: "duplicate" });
      expect(
        yield* db.connectSlackEvent.findMany({
          orderBy: { id: "asc" },
          select: { id: true, installationId: true, payload: true },
        }),
      ).toStrictEqual([
        { id: "Ev0ECHOELSEWHERE", installationId, payload: null },
        { id: "Ev0ELSEWHERE", installationId, payload: null },
      ]);
      expect(yield* deliveriesFor("Ev0ELSEWHERE")).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("routes a reaction as an update of the reacted message", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      yield* send(
        callback({
          eventId: "Ev0REACT",
          event: {
            type: "reaction_added",
            user: "U0VENDOR",
            reaction: "tada",
            item: { type: "message", channel: CHANNEL, ts: REPLY_TS },
          },
        }),
      );

      expect(yield* deliveriesFor("Ev0REACT")).toMatchObject([
        { op: "update", sourceRowId: REPLY_TS, sourceRootId: REPLY_TS },
        { op: "update", sourceRowId: REPLY_TS, sourceRootId: REPLY_TS },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("revokes the installation when the app is uninstalled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { installationId, slackPeerId } = yield* connectSlackChannel;

      const response = yield* send(
        callback({ eventId: "Ev0UNINSTALL", event: { type: "app_uninstalled" } }),
      );

      expect(response).toStrictEqual({ status: "ok" });
      expect(yield* storedPayloads).toStrictEqual([{ id: "Ev0UNINSTALL", payload: null }]);
      expect(
        yield* db.slackInstallation.findUniqueOrThrow({
          where: { id: installationId },
          include: { secret: true },
        }),
      ).toMatchObject({ status: "revoked", secret: null });
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: slackPeerId } }),
      ).toMatchObject({ status: "paused", statusReason: "app_uninstalled" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects a delivery with a bad signature", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      const error = yield* Effect.flip(
        send(callback({ eventId: "Ev0FORGED", event: message({}) }), { secret: "other" }),
      );

      expect(error).toMatchObject({ _tag: "WebhookSignatureError", reason: "SignatureMismatch" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("acknowledges an event from an unknown Slack team without storing it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* connectSlackChannel;

      const response = yield* send(
        callback({ eventId: "Ev0STRANGER", event: message({}), teamId: "T0STRANGER" }),
      );

      expect(response).toStrictEqual({ status: "ignored" });
      expect(yield* db.connectSlackEvent.count({})).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});
