import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { SlackRateLimitedError } from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { userDisplayName } from "@reintersect/effect/utils";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  Ref,
  TestClock,
} from "effect";
import { postConversionNotice, slackConversionNotice } from "#connect/slack/conversionNotice";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "conversion-notice-connection";
const HOST_PEER_ID = "conversion-notice-host";
const SLACK_PEER_ID = "conversion-notice-slack";
const CONVERTED_PEER_ID = "conversion-notice-converted";
const INSTALLATION_ID = "conversion-notice-installation";
const CHANNEL_ID = "C123";
const NOTICE_TS = "1790000000.000900";
const TARGET = { chatPeerId: SLACK_PEER_ID, convertedPeerId: CONVERTED_PEER_ID };

interface SlackCall {
  readonly method: string;
  readonly options: Readonly<Record<string, unknown>>;
}

class SlackCalls extends Context.Tag("test/conversionNotice/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

class PostFailure extends Context.Tag("test/conversionNotice/PostFailure")<
  PostFailure,
  Ref.Ref<Option.Option<SlackRateLimitedError>>
>() {}

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;
    const failure = yield* PostFailure;

    const record = (method: string, options: Readonly<Record<string, unknown>>) =>
      Ref.update(calls, Array.append({ method, options }));

    return Slack.make({
      ...makeSlackStub(),
      postBotMessage: ({ channelId, text }) =>
        record("postBotMessage", { channelId, text }).pipe(
          Effect.zipRight(Ref.get(failure)),
          Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
          Effect.as({ ts: NOTICE_TS, channel: channelId }),
        ),
      pinMessage: ({ channelId, ts }) => record("pinMessage", { channelId, ts }),
      unpinMessage: ({ channelId, ts }) => record("unpinMessage", { channelId, ts }),
      revokeToken: (token) => record("revokeToken", { token: Redacted.value(token) }),
    });
  }),
);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = Layer.mergeAll(SlackStubLayer, EncryptionLayer).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(SlackCalls, Ref.make<ReadonlyArray<SlackCall>>([])),
      Layer.effect(PostFailure, Ref.make(Option.none<SlackRateLimitedError>())),
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);
  yield* db.team.create({
    data: {
      id: "conversion-notice-team",
      name: "Launch",
      emoji: "🚀",
      slug: "conversion-notice-team",
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.connectChatInstallation.create({
    data: {
      provider: "slack",
      id: INSTALLATION_ID,
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: "T123",
      externalWorkspaceName: "Acme",
      appId: "A123",
      botId: "B123",
      botUserId: "U_BOT",
      installedByExternalUserId: "U123",
      status: "active",
    },
  });

  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId: INSTALLATION_ID,
    token: Redacted.make("xoxb-test"),
  });

  yield* db.connectChatInstallationSecret.create({
    data: { installationId: INSTALLATION_ID, tokenEnvelope },
  });
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: "conversion-notice-team",
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "disconnected",
        statusReason: "converted",
        chatInstallationId: INSTALLATION_ID,
        chatChannelId: CHANNEL_ID,
        displayName: "Acme",
      },
    ],
  });
  yield* db.teamConnectionPeer.create({
    data: {
      id: CONVERTED_PEER_ID,
      connectionId: CONNECTION_ID,
      kind: "reintersect",
      role: "peer",
      status: "active",
      organizationId: SANDBOX_ORG_ID,
      displayName: "Sandbox",
      convertedFromPeerId: SLACK_PEER_ID,
    },
  });
});

const slackCalls = Effect.flatMap(SlackCalls, Ref.get);

const installationState = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.connectChatInstallation.findUniqueOrThrow({
    where: { id: INSTALLATION_ID },
    select: { status: true, secret: { select: { installationId: true } } },
  });
});

describe("postConversionNotice", () => {
  it.effect("posts and pins the final notice, then releases the Slack installation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* postConversionNotice(TARGET);

      const converter = yield* db.user.findUniqueOrThrow({ where: { id: BRUNO_USER_ID } });

      expect(yield* slackCalls).toStrictEqual([
        {
          method: "postBotMessage",
          options: {
            channelId: CHANNEL_ID,
            text: slackConversionNotice(userDisplayName(converter)),
          },
        },
        { method: "pinMessage", options: { channelId: CHANNEL_ID, ts: NOTICE_TS } },
        { method: "revokeToken", options: { token: "xoxb-test" } },
      ]);
      expect(yield* installationState).toStrictEqual({ status: "revoked", secret: null });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the conversion notice and unpins the connect notice once it is pinned", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { chatNoticeMessageId: "1780000000.000100" },
      });
      yield* postConversionNotice(TARGET);

      expect(Array.map(yield* slackCalls, ({ method, options }) => [method, options.ts])).toEqual([
        ["postBotMessage", undefined],
        ["pinMessage", NOTICE_TS],
        ["unpinMessage", "1780000000.000100"],
        ["revokeToken", undefined],
      ]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { id: SLACK_PEER_ID },
          select: { chatNoticeMessageId: true },
        }),
      ).toStrictEqual({ chatNoticeMessageId: NOTICE_TS });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps an installation that another live channel still uses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.create({
        data: {
          id: "conversion-notice-other-channel",
          connectionId: CONNECTION_ID,
          kind: "slack",
          role: "peer",
          status: "active",
          chatInstallationId: INSTALLATION_ID,
          chatChannelId: "C999",
          displayName: "Acme",
        },
      });
      yield* postConversionNotice(TARGET);

      expect(Array.map(yield* slackCalls, ({ method }) => method)).toStrictEqual([
        "postBotMessage",
        "pinMessage",
      ]);
      expect(yield* installationState).toStrictEqual({
        status: "active",
        secret: { installationId: INSTALLATION_ID },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stays silent when the Slack peer did not leave through a conversion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "active", statusReason: null },
      });
      yield* postConversionNotice(TARGET);

      expect(yield* slackCalls).toStrictEqual([]);
      expect(yield* installationState).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails for a retry when Slack rate limits the post and pins nothing", () =>
    Effect.gen(function* () {
      const failure = yield* PostFailure;

      yield* setup;
      yield* Ref.set(
        failure,
        Option.some(
          new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 1000 }),
        ),
      );

      const exit = yield* Effect.exit(postConversionNotice(TARGET));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(Array.map(yield* slackCalls, ({ method }) => method)).toStrictEqual([
        "postBotMessage",
      ]);
      expect(yield* installationState).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(testLayer)),
  );
});
