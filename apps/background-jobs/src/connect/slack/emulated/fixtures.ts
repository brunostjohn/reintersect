import type { ConnectObjectKind, ConnectOp } from "@reintersect/database/generatedClient";
import type {
  EmulatedSlackEvent,
  SlackEmulatorPersonName,
} from "@reintersect/effect/test/slackEmulator";
import { BunFileSystem } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { RedisTestLayer, S3TestLayer } from "@reintersect/effect/test";
import {
  installSlackEmulatorBot,
  postedSlackText,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "@reintersect/effect/test/slackEmulator";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { ConfigProvider, Effect, FiberMap, Layer } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ReintersectApplier } from "#connect/applyReintersect";
import { DiscordApplier } from "#connect/discord/applier";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { makeLaneRunner, startReadyLanes } from "#connect/drain";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import { SlackApplier } from "#connect/slack/deliverSlack";
import { ConnectAppliers } from "#connect/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

export const CONNECTION_ID = "emulated-connection";

export const HOST_PEER_ID = "emulated-host";

export const SLACK_PEER_ID = "emulated-slack";

export const HOST_TEAM_ID = "emulated-team";

export const INSTALLATION_ID = "emulated-installation";

export const EMULATED_FLOW_TIMEOUT = 60_000;

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const DiscordOriginStub = Layer.succeed(
  DiscordOriginApplier,
  DiscordOriginApplier.make({ apply: () => Effect.dieMessage("unexpected discord origin") }),
);

const AppliersLayer = Layer.effect(
  ConnectAppliers,
  Effect.all({ reintersect: ReintersectApplier, slack: SlackApplier, discord: DiscordApplier }),
).pipe(
  Layer.provide(
    Layer.mergeAll(
      ReintersectApplier.DefaultWithoutDependencies,
      SlackApplier.Default,
      DiscordApplier.Default,
    ),
  ),
);

const emulatedConnectLayer = <Hooks, HooksError>(hooks: Layer.Layer<Hooks, HooksError>) =>
  AppliersLayer.pipe(
    Layer.provideMerge(SlackOriginApplier.DefaultWithoutDependencies),
    Layer.provideMerge(DiscordOriginStub),
    Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
    Layer.provideMerge(
      Layer.mergeAll(
        BackgroundJobsTestLayer,
        EncryptionLayer,
        S3TestLayer,
        BunFileSystem.layer,
        SlackEmulatorTestLayer,
        hooks,
      ),
    ),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

export const EmulatedConnectLayer = emulatedConnectLayer(Layer.empty);

const ChatFlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

export const EmulatedChatConnectLayer = emulatedConnectLayer(ChatFlagOn);

export const EmulatedStructuredChatConnectLayer = emulatedConnectLayer(
  Layer.merge(
    ChatFlagOn,
    StructuringSchedulingLive.pipe(
      Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
    ),
  ),
);

export const connectEmulatedChannel = Effect.gen(function* () {
  const db = yield* PrismaService;
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;
  const encryption = yield* AgentEnvironmentEncryption;

  const grant = yield* installSlackEmulatorBot("ada");
  const channelId = emulator.channels.launch;

  yield* slack.joinConversation({ token: grant.accessToken, channelId });
  yield* db.team.create({
    data: {
      id: HOST_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: HOST_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });

  const bruno = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });

  yield* db.connectChatInstallation.create({
    data: {
      provider: "slack",
      id: INSTALLATION_ID,
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: grant.teamId,
      externalWorkspaceName: grant.teamName,
      appId: grant.appId,
      botId: grant.botUserId,
      botUserId: grant.botUserId,
      installedByExternalUserId: grant.installedBySlackUserId,
      scopes: [...grant.scopes],
      status: "active",
    },
  });

  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId: INSTALLATION_ID,
    token: grant.accessToken,
  });

  yield* db.connectChatInstallationSecret.create({
    data: { installationId: INSTALLATION_ID, tokenEnvelope },
  });
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: "emulated-nonce" } },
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
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "active",
        chatInstallationId: INSTALLATION_ID,
        chatChannelId: channelId,
        chatChannelName: "launch",
        displayName: grant.teamName,
      },
    ],
  });

  return { channelId, token: grant.accessToken, brunoTeamMemberId: bruno.id };
});

export interface IngestSlackEventOptions {
  readonly event: EmulatedSlackEvent;
  readonly op: ConnectOp;
  readonly objectKind: ConnectObjectKind;
  readonly sourceRowId: string;
  readonly sourceRootId: string;
}

export const ingestSlackEvent = Effect.fn("test.connect.ingestSlackEvent")(function* ({
  event,
  ...route
}: IngestSlackEventOptions) {
  const db = yield* PrismaService;

  const payload = yield* event.callback;

  yield* db.connectChatEvent.create({
    data: { id: payload.event_id, provider: "slack", installationId: INSTALLATION_ID, payload },
  });
  yield* db.connectDelivery.create({
    data: {
      connectionId: CONNECTION_ID,
      sourcePeerId: SLACK_PEER_ID,
      targetPeerId: HOST_PEER_ID,
      externalEventId: payload.event_id,
      ...route,
    },
  });
});

export interface PostFromSlackOptions {
  readonly as: SlackEmulatorPersonName;
  readonly text: string;
  readonly threadTs?: string;
}

export const postFromSlack = Effect.fn("test.connect.postFromSlack")(function* ({
  as,
  text,
  threadTs,
}: PostFromSlackOptions) {
  const emulator = yield* SlackEmulator;

  const ts = yield* emulator.post({ as, channel: emulator.channels.launch, text, threadTs });
  const event = yield* emulator.lastEvent(postedSlackText(text));

  yield* ingestSlackEvent({
    event,
    op: "insert",
    objectKind: threadTs === undefined ? "post" : "reply",
    sourceRowId: ts,
    sourceRootId: threadTs ?? ts,
  });

  return ts;
});

export const drainConnect = Effect.gen(function* () {
  const runner = yield* makeLaneRunner("emulated-worker:1:test");

  yield* startReadyLanes(runner);
  yield* FiberMap.awaitEmpty(runner.lanes);
}).pipe(Effect.scoped);

export const startSlackConversation = Effect.gen(function* () {
  const connected = yield* connectEmulatedChannel;
  const anchor = yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });

  yield* drainConnect;

  const post = yield* Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.findFirstOrThrow({ where: { teamId: HOST_TEAM_ID } }),
  );

  return { ...connected, anchor, postId: post.id };
});
