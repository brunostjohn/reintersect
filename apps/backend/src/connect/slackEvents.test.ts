import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { SlackEventVerifier } from "@reintersect/effect/services";
import {
  applyRosterJoin,
  CONNECT_ROSTER_SYNC_JOB_OPTIONS,
  CONNECT_WAKE_CHANNEL,
  freezeRoster,
} from "@reintersect/effect/services/connect";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Array, ConfigProvider, Effect, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { chooseChannel } from "./slackChannels";
import { handleSlackEvent } from "./slackEvents";
import {
  installSlackFromInvite,
  makeSlackFake,
  SLACK_GRANT,
  SlackConnectTestLayer,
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
  SlackConnectTestLayer,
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
    installationId: slackPeer.chatInstallationId ?? "",
  };
});

const WAKE = { channel: CONNECT_WAKE_CHANNEL, message: "wake" };

const settle = Effect.forEach(Array.range(1, 20), () => Effect.yieldNow(), { discard: true });

const wakesDuring = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.map(
    observeRedisPublications({ operation: Effect.zipLeft(operation, settle) }),
    ({ result, publications }) => ({
      result,
      wakes: Array.filter(publications, ({ channel }) => channel === CONNECT_WAKE_CHANNEL),
    }),
  );

const storedPayloads = Effect.flatMap(PrismaService, (db) =>
  db.connectChatEvent.findMany({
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
      const stored = yield* db.connectChatEvent.findUniqueOrThrow({ where: { id: "Ev0POST" } });

      expect(response).toStrictEqual({ status: "ok" });
      expect(stored).toMatchObject({
        provider: "slack",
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
      expect(yield* db.connectChatEvent.count({ where: { id: "Ev0RETRY" } })).toBe(1);
      expect(yield* deliveriesFor("Ev0RETRY")).toHaveLength(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("wakes the Connect drain once the event and its deliveries are stored", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      const { result, wakes } = yield* wakesDuring(
        send(callback({ eventId: "Ev0WAKE", event: message({}) })),
      );

      expect(result).toStrictEqual({ status: "ok" });
      expect(wakes).toStrictEqual([WAKE]);
      expect(yield* deliveriesFor("Ev0WAKE")).toHaveLength(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("wakes nothing for a redelivery or an event that queues no delivery", () =>
    Effect.gen(function* () {
      yield* connectSlackChannel;

      const payload = callback({ eventId: "Ev0WAKEONCE", event: message({}) });

      const stored = yield* wakesDuring(send(payload));
      const { result, wakes } = yield* wakesDuring(
        Effect.all([
          send(payload, { retryNumber: 1 }),
          send(callback({ eventId: "Ev0ELSEWHERE", event: message({ channel: "C0OTHER" }) })),
          send(callback({ eventId: "Ev0BOT", event: message({ bot_id: "B0REINTERSECT" }) })),
        ]),
      );

      expect(stored.wakes).toStrictEqual([WAKE]);
      expect(result).toStrictEqual([{ status: "duplicate" }, { status: "ok" }, { status: "ok" }]);
      expect(wakes).toStrictEqual([]);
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
        yield* db.connectChatEvent.findMany({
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
        yield* db.connectChatInstallation.findUniqueOrThrow({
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
      expect(yield* db.connectChatEvent.count({})).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});

const JOINED_AT = new Date(NOW_MS - 3_600_000);
const LEFT_AT = new Date(NOW_MS + 999);

const rosterSyncJobs = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.filter(
    yield* jobs.getScheduledJobs,
    ({ jobId }) => jobId === "connect-chat-roster-sync",
  );
});

const seedRosterMember = (peerId: string, externalUserId: string, displayName: string) =>
  applyRosterJoin({
    peerId,
    member: { externalUserId, displayName, avatarUrl: null, isBot: false },
    at: JOINED_AT,
  });

const rosterRows = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember.findMany({
      where: { peerId },
      orderBy: { externalUserId: "asc" },
      select: {
        externalUserId: true,
        displayName: true,
        avatarUrl: true,
        state: true,
        leftAt: true,
      },
    }),
  );

const rosterCount = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer
      .findUniqueOrThrow({ where: { id: peerId }, select: { rosterCount: true } })
      .pipe(Effect.map((peer) => peer.rosterCount)),
  );

const membership = (type: string, fields: Readonly<Record<string, unknown>> = {}) => ({
  type,
  user: "U0VENDOR",
  channel: CHANNEL,
  channel_type: "C",
  team: SLACK_GRANT.teamId,
  ...fields,
});

const userChange = (profile: Readonly<Record<string, unknown>>, deleted = false) => ({
  type: "user_change",
  user: { id: "U0VENDOR", team_id: SLACK_GRANT.teamId, deleted, profile },
});

describe("handleSlackEvent roster events", () => {
  it.effect("schedules a full roster sync once the channel is connected", () =>
    Effect.gen(function* () {
      const { slackPeerId } = yield* connectSlackChannel;

      expect(yield* rosterSyncJobs).toMatchObject([
        {
          jobId: "connect-chat-roster-sync",
          payload: { peerId: slackPeerId },
          options: CONNECT_ROSTER_SYNC_JOB_OPTIONS,
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("queues a one-person refresh when someone joins the connected channel", () =>
    Effect.gen(function* () {
      const { slackPeerId } = yield* connectSlackChannel;
      const joined = callback({ eventId: "Ev0JOIN", event: membership("member_joined_channel") });

      const response = yield* send(joined);
      const retried = yield* send(joined, { retryNumber: 1 });

      yield* send(
        callback({
          eventId: "Ev0JOINELSEWHERE",
          event: membership("member_joined_channel", { channel: "C0RANDOM" }),
        }),
      );

      const refresh = {
        jobId: "connect-chat-roster-sync",
        payload: { peerId: slackPeerId, externalUserIds: ["U0VENDOR"] },
        idempotencyKey: `${slackPeerId}-Ev0JOIN`,
        options: CONNECT_ROSTER_SYNC_JOB_OPTIONS,
      };

      expect(response).toStrictEqual({ status: "ok" });
      expect(retried).toStrictEqual({ status: "duplicate" });
      expect(Array.drop(yield* rosterSyncJobs, 1)).toStrictEqual([refresh, refresh]);
      expect(yield* deliveriesFor("Ev0JOIN")).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("takes a leaver off the roster at once and keeps the count right", () =>
    Effect.gen(function* () {
      const { slackPeerId } = yield* connectSlackChannel;
      const left = callback({ eventId: "Ev0LEFT", event: membership("member_left_channel") });

      yield* seedRosterMember(slackPeerId, "U0VENDOR", "Vendor");
      yield* seedRosterMember(slackPeerId, "U0STAYS", "Stays");
      yield* send(left);
      yield* send(left, { retryNumber: 1 });

      expect(yield* rosterRows(slackPeerId)).toMatchObject([
        { externalUserId: "U0STAYS", state: "present", leftAt: null },
        { externalUserId: "U0VENDOR", state: "left", leftAt: LEFT_AT },
      ]);
      expect(yield* rosterCount(slackPeerId)).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("renames a person on user_change and removes a deactivated one", () =>
    Effect.gen(function* () {
      const { slackPeerId } = yield* connectSlackChannel;

      yield* seedRosterMember(slackPeerId, "U0VENDOR", "Vendor");
      yield* seedRosterMember(slackPeerId, "U0STAYS", "Stays");
      yield* send(
        callback({
          eventId: "Ev0RENAME",
          event: userChange({
            display_name: "",
            real_name: "Vera Vendor",
            image_192: "https://avatars.slack-edge.com/vera_192.png",
            image_72: "https://avatars.slack-edge.com/vera_72.png",
          }),
        }),
      );

      expect(yield* rosterRows(slackPeerId)).toMatchObject([
        { externalUserId: "U0STAYS", displayName: "Stays", state: "present" },
        {
          externalUserId: "U0VENDOR",
          displayName: "Vera Vendor",
          avatarUrl: "https://avatars.slack-edge.com/vera_192.png",
          state: "present",
        },
      ]);

      yield* send(
        callback({ eventId: "Ev0GONE", event: userChange({ real_name: "Vera Vendor" }, true) }),
      );

      expect(yield* rosterRows(slackPeerId)).toMatchObject([
        { externalUserId: "U0STAYS", state: "present" },
        { externalUserId: "U0VENDOR", displayName: "Vera Vendor", state: "left" },
      ]);
      expect(yield* rosterCount(slackPeerId)).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves a frozen roster as it was", () =>
    Effect.gen(function* () {
      const { slackPeerId } = yield* connectSlackChannel;

      yield* seedRosterMember(slackPeerId, "U0VENDOR", "Vendor");
      yield* freezeRoster({ peerId: slackPeerId, at: new Date(NOW_MS) });
      yield* send(callback({ eventId: "Ev0LEFT", event: membership("member_left_channel") }));
      yield* send(
        callback({ eventId: "Ev0RENAME", event: userChange({ real_name: "Vera Vendor" }) }),
      );
      yield* send(callback({ eventId: "Ev0JOIN", event: membership("member_joined_channel") }));

      expect(yield* rosterRows(slackPeerId)).toMatchObject([
        { externalUserId: "U0VENDOR", displayName: "Vendor", state: "present" },
      ]);
      expect(yield* rosterSyncJobs).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );
});
