import type { ConnectDelivery } from "@reintersect/database/generatedClient";
import type {
  DiscordEmulatorDispatch,
  EmulatedDiscordChannel,
} from "@reintersect/effect/test/discordEmulator";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import {
  AgentEnvironmentEncryption,
  DiscordApi,
  DiscordConnect,
  LinkFetcher,
} from "@reintersect/effect/services";
import { ingestChatEvent } from "@reintersect/effect/services/connect";
import { AiObservabilityTestLayer, PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
  DiscordEmulatorTestLayer,
  seedDiscordEmulatorGuild,
} from "@reintersect/effect/test/discordEmulator";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Context,
  Effect,
  Exit,
  identity,
  Layer,
  Option,
  Predicate,
  Redacted,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { fileLine, noticeLine } from "#connect/chat/standInInbound";
import { DiscordApplier } from "#connect/discord/applier";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { DiscordGuildCache } from "#connect/discord/gateway/cache";
import { runDiscordCatchUp } from "#connect/discord/gateway/catchUp";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { DiscordRosterHooksNoop } from "#connect/discord/gateway/rosterHooks";
import { routeDiscordDispatch } from "#connect/discord/gateway/route";
import { DiscordEncryptionTestLayer } from "#connect/discord/testFixtures";
import { DISCORD_CONNECT_WEBHOOK_NAME } from "#connect/discord/types";
import { ApplyOutcome, ConnectApplyRateLimitedError } from "#connect/types";
import { ConnectDiscordTitle } from "#jobs/connectDiscordTitle";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");
const CONNECTION_ID = "discord-inbound-connection";
const HOST_PEER_ID = "discord-inbound-host";
const DISCORD_PEER_ID = "discord-inbound-peer";
const HOST_TEAM_ID = "discord-inbound-team";
const INSTALLATION_ID = "discord-inbound-installation";
const CDN = "https://cdn.discordapp.com";
const LARGE_FILE_BYTES = 30 * 1024 * 1024;
const DISCORD_RETRY_AFTER_MS = 120_050;

const { GatewayDispatchEvents: Events } = DiscordApi;

const THREAD_EVENTS: ReadonlyArray<string> = [
  Events.ThreadCreate,
  Events.ThreadUpdate,
  Events.ThreadDelete,
];

const SELF = {
  botUserId: DISCORD_EMULATOR_CONNECT_APP.clientId,
  applicationId: DISCORD_EMULATOR_CONNECT_APP.clientId,
};

class Captured extends Context.Tag("test/DiscordInboundCaptured")<
  Captured,
  {
    readonly dispatches: Ref.Ref<ReadonlyArray<DiscordEmulatorDispatch>>;
    readonly sequence: Ref.Ref<number>;
  }
>() {}

const CapturedLayer = Layer.effect(
  Captured,
  Effect.all({
    dispatches: Ref.make<ReadonlyArray<DiscordEmulatorDispatch>>([]),
    sequence: Ref.make(1),
  }),
);

const CdnLayer = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-length": "4" },
        }),
      ),
    ),
  ),
);

const originLayer = <Hooks>(hooks: Layer.Layer<Hooks>) =>
  DiscordOriginApplier.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
    Layer.provideMerge(
      Layer.mergeAll(
        BackgroundJobsTestLayer,
        S3TestLayer,
        BunFileSystem.layer,
        CdnLayer,
        DiscordEmulatorTestLayer,
        CapturedLayer,
        hooks,
      ),
    ),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

const testLayer = originLayer(Layer.empty);

const chatTestLayer = originLayer(
  Layer.succeed(CircleChatFlag, CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) })),
);

const ChannelPointer = Schema.Struct({ channel_id: Schema.String });

const cachedChannel = ({ id, guildId, type, name, parentId, flags }: EmulatedDiscordChannel) => ({
  id,
  guildId,
  type,
  name: Option.some(name),
  parentId,
  flags,
  overwrites: [],
});

const setup = (connected: "launch" | "ideas") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const emulator = yield* DiscordEmulator;
    const { dispatches } = yield* Captured;

    yield* TestClock.setTime(NOW);

    const scenario = yield* seedDiscordEmulatorGuild;
    const channel = scenario.channels[connected];

    yield* emulator.attachGateway({
      url: "wss://gateway.discord.test",
      dispatch: (dispatch) => Ref.update(dispatches, Array.append(dispatch)),
    });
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
    yield* db.teamMember.create({
      data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
    });
    yield* db.connectChatInstallation.create({
      data: {
        id: INSTALLATION_ID,
        provider: "discord",
        organizationId: REINTERSECT_ORG_ID,
        externalWorkspaceId: scenario.guild.id,
        externalWorkspaceName: "Acme",
        appId: DISCORD_EMULATOR_CONNECT_APP.clientId,
        botUserId: DISCORD_EMULATOR_CONNECT_APP.clientId,
        installedByExternalUserId: scenario.people.ada.id,
        status: "active",
      },
    });
    yield* db.teamConnection.create({
      data: {
        id: CONNECTION_ID,
        status: "active",
        hostPeerId: HOST_PEER_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
        secret: { create: { linkNonce: "discord-inbound-nonce" } },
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
          id: DISCORD_PEER_ID,
          connectionId: CONNECTION_ID,
          kind: "discord",
          role: "peer",
          status: "active",
          chatInstallationId: INSTALLATION_ID,
          chatChannelId: channel.id,
          chatChannelName: channel.name,
          chatChannelKind: connected === "ideas" ? "forum" : "text",
          displayName: "Acme",
        },
      ],
    });

    return { ...scenario, channel };
  });

const applyDelivery = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* DiscordOriginApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: DISCORD_PEER_ID },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: HOST_PEER_ID },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

const routeCaptured = (dispatch: DiscordEmulatorDispatch, sequence: number) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const pointer = Option.filter(
      Option.map(Schema.decodeUnknownOption(ChannelPointer)(dispatch.data), (d) => d.channel_id),
      () => !Array.contains(THREAD_EVENTS, dispatch.type),
    );
    const channel = yield* Effect.transposeMapOption(pointer, emulator.channel).pipe(
      Effect.map((found) => Option.map(Option.flatten(found), cachedChannel)),
    );

    return routeDiscordDispatch({
      dispatch: { t: dispatch.type, s: sequence, d: dispatch.data },
      self: SELF,
      channel,
    });
  });

const ingested = (dispatch: DiscordEmulatorDispatch) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const { sequence } = yield* Captured;

    const routed = yield* routeCaptured(dispatch, yield* Ref.getAndUpdate(sequence, (n) => n + 1));

    return yield* Effect.forEach(routed, (event) =>
      Effect.gen(function* () {
        yield* ingestChatEvent({
          provider: "discord",
          installationIds: [INSTALLATION_ID],
          eventId: event.eventId,
          channelId: Option.some(event.channelId),
          route: Option.some(event.route),
          payload: event.payload,
          revokeReason: Option.none(),
        });

        return yield* db.connectDelivery.findMany({
          where: { externalEventId: event.eventId, targetPeerId: HOST_PEER_ID },
          orderBy: { id: "asc" },
        });
      }),
    ).pipe(Effect.map(Array.flatten));
  });

const deliverCaptured = (
  reorder: (
    dispatches: ReadonlyArray<DiscordEmulatorDispatch>,
  ) => ReadonlyArray<DiscordEmulatorDispatch> = identity,
) =>
  Effect.gen(function* () {
    const { dispatches } = yield* Captured;

    const pending = reorder(yield* Ref.getAndSet(dispatches, []));

    return yield* Effect.forEach(pending, (dispatch) =>
      Effect.flatMap(ingested(dispatch), (deliveries) =>
        Effect.forEach(deliveries, (delivery) =>
          Effect.map(applyDelivery(delivery), (outcome) => ({ event: dispatch.type, outcome })),
        ),
      ),
    ).pipe(Effect.map(Array.flatten));
  });

const enqueue = (dispatch: DiscordEmulatorDispatch) =>
  Effect.flatMap(Captured, ({ dispatches }) => Ref.update(dispatches, Array.append(dispatch)));

const mirrored = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: {
        originPeerId_originRowId: { originPeerId: DISCORD_PEER_ID, originRowId: messageId },
      },
      select: { id: true, kind: true, rootObjectId: true, retractedAt: true, replicas: true },
    });
    const discord = Array.findFirst(object.replicas, ({ peerId }) => peerId === DISCORD_PEER_ID);
    const host = Array.findFirst(object.replicas, ({ peerId }) => peerId === HOST_PEER_ID);

    return { object, discord: Option.getOrThrow(discord), host: Option.getOrThrow(host) };
  });

const hostConversation = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { host } = yield* mirrored(messageId);

    return yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: host.postId ?? "" },
      select: {
        id: true,
        title: true,
        content: true,
        comments: { select: { id: true } },
        author: {
          select: {
            id: true,
            kind: true,
            sourcePeerId: true,
            externalUserId: true,
            externalWorkspaceName: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
    });
  });

const outcomesOf = (
  delivered: ReadonlyArray<{ readonly event: string; readonly outcome: ApplyOutcome }>,
  event: string,
) =>
  Array.filterMap(delivered, (entry) =>
    entry.event === event ? Option.some(entry.outcome) : Option.none(),
  );

const titleJobs = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  Array.filter(({ jobId }) => jobId === "connect-discord-title"),
);

describe("DiscordOriginApplier", () => {
  it.effect(
    "opens a conversation, reacts to its anchor, links the roster and schedules its title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* DiscordEmulator;
        const posthog = yield* PosthogTest;

        const { channel, people } = yield* setup("launch");
        const message = yield* emulator.post({
          as: people.grace.id,
          channelId: channel.id,
          content: "Shipping on Thursday. Anyone around?",
        });
        const delivered = yield* deliverCaptured();
        const conversation = yield* hostConversation(message.id);
        const { object, discord } = yield* mirrored(message.id);
        const roster = yield* db.connectChannelMember.findUniqueOrThrow({
          where: {
            peerId_externalUserId: { peerId: DISCORD_PEER_ID, externalUserId: people.grace.id },
          },
        });
        const peer = yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { id: DISCORD_PEER_ID },
        });
        const reactions = yield* emulator.reactions(channel.id, message.id);
        const events = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_conversation_mirrored",
        );

        expect(Array.map(delivered, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
        expect(object).toMatchObject({ kind: "post", rootObjectId: null, retractedAt: null });
        expect(discord).toMatchObject({
          chatMessageId: message.id,
          chatAnchorId: message.id,
          chatThreadId: null,
          burstState: {
            anchorId: message.id,
            memberIds: [message.id],
            title: "Shipping on Thursday.",
            acknowledged: true,
          },
        });
        expect(conversation).toMatchObject({
          title: textDocument("Shipping on Thursday."),
          content: textDocument("Shipping on Thursday. Anyone around?"),
          author: {
            kind: "external",
            sourcePeerId: DISCORD_PEER_ID,
            externalUserId: people.grace.id,
            externalWorkspaceName: "Acme",
            displayName: "Grace Hopper",
            avatarUrl: expect.stringContaining(`${CDN}/embed/avatars/`),
          },
        });
        expect(roster).toMatchObject({
          state: "present",
          displayName: "Grace Hopper",
          actorId: conversation.author.id,
        });
        expect(peer.chatCursorMessageId).toBe(message.id);
        expect(reactions).toEqual([
          expect.objectContaining({
            emoji: { id: Option.none(), name: "👀" },
            userIds: [DISCORD_EMULATOR_CONNECT_APP.clientId],
          }),
        ]);
        expect(yield* titleJobs).toMatchObject([
          { jobId: "connect-discord-title", payload: { objectId: object.id } },
        ]);
        expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
          { target_connection_id: CONNECTION_ID, direction: "inbound", peer_kind: "discord" },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("joins the burst, follows inline replies and adopts a thread on the anchor", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const first = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipping on Thursday.",
      });
      const second = yield* emulator.post({
        as: people.linus.id,
        channelId: channel.id,
        content: "Works for me.",
      });

      yield* deliverCaptured();
      yield* TestClock.adjust("30 minutes");

      const inline = yield* emulator.post({
        as: people.linus.id,
        channelId: channel.id,
        content: "Still on?",
        replyToId: first.id,
      });
      const thread = yield* emulator.startThread({
        as: people.linus.id,
        channelId: channel.id,
        messageId: first.id,
        name: "Thursday",
      });
      const inThread = yield* emulator.post({
        as: people.grace.id,
        channelId: thread.id,
        content: "Yes, still on.",
      });
      const delivered = yield* deliverCaptured();
      const anchor = yield* mirrored(first.id);
      const conversation = yield* hostConversation(first.id);
      const replies = yield* Effect.forEach([second, inline, inThread], ({ id }) => mirrored(id));

      expect(Array.map(replies, ({ object }) => object)).toMatchObject([
        { kind: "reply", rootObjectId: anchor.object.id },
        { kind: "reply", rootObjectId: anchor.object.id },
        { kind: "reply", rootObjectId: anchor.object.id },
      ]);
      expect(outcomesOf(delivered, Events.ThreadCreate)).toEqual([ApplyOutcome.delivered()]);
      expect(anchor.discord.chatThreadId).toBe(thread.id);
      expect(anchor.discord.burstState?.memberIds).toEqual([first.id, second.id]);
      expect(conversation.comments).toHaveLength(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens a forum post with its name in either event order and follows renames", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("ideas");
      const first = yield* emulator.createPost({
        as: people.grace.id,
        channelId: channel.id,
        name: "Dark mode",
        content: "Could we add dark mode?",
      });

      yield* deliverCaptured(Array.reverse);

      const second = yield* emulator.createPost({
        as: people.linus.id,
        channelId: channel.id,
        name: "Keyboard shortcuts",
        content: "A shortcut for search, please.",
      });
      const reply = yield* emulator.post({
        as: people.grace.id,
        channelId: second.thread.id,
        content: "Agreed.",
      });

      yield* emulator.updateThread({ threadId: first.thread.id, name: "Dark mode everywhere" });

      const delivered = yield* deliverCaptured();
      const renamed = yield* hostConversation(first.message.id);
      const opened = yield* hostConversation(second.message.id);
      const anchor = yield* mirrored(second.message.id);
      const placedReply = yield* mirrored(reply.id);
      const reactions = yield* emulator.reactions(second.thread.id, second.message.id);
      const firstAnchor = yield* db.connectReplica.findUniqueOrThrow({
        where: {
          peerId_chatMessageId: { peerId: DISCORD_PEER_ID, chatMessageId: first.message.id },
        },
      });

      expect(first.message.id).toBe(first.thread.id);
      expect(outcomesOf(delivered, Events.ThreadCreate)).toEqual([
        ApplyOutcome.skipped({ reason: "forum_post" }),
      ]);
      expect(outcomesOf(delivered, Events.ThreadUpdate)).toEqual([ApplyOutcome.delivered()]);
      expect(renamed.title).toEqual(textDocument("Dark mode everywhere"));
      expect(firstAnchor.burstState?.title).toBe("Dark mode everywhere");
      expect(opened.title).toEqual(textDocument("Keyboard shortcuts"));
      expect(anchor.discord).toMatchObject({
        chatThreadId: second.thread.id,
        burstState: { title: "Keyboard shortcuts", acknowledged: true },
      });
      expect(placedReply.object.rootObjectId).toBe(anchor.object.id);
      expect(Array.map(reactions, ({ emoji }) => emoji.name)).toEqual(["👀"]);
      expect(yield* titleJobs).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens a standalone thread as its own conversation titled with the thread name", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, guild, people } = yield* setup("launch");
      const thread = yield* emulator.seedThread({
        parentId: channel.id,
        name: "Release checklist",
        ownerId: people.grace.id,
      });

      yield* enqueue({
        type: Events.ThreadCreate,
        data: {
          id: thread.id,
          guild_id: guild.id,
          parent_id: channel.id,
          type: thread.type,
          name: thread.name,
          owner_id: people.grace.id,
          newly_created: true,
        },
      });

      const opener = yield* emulator.post({
        as: people.grace.id,
        channelId: thread.id,
        content: "Step one: tag the build.",
      });
      const answer = yield* emulator.post({
        as: people.linus.id,
        channelId: thread.id,
        content: "Tagged.",
      });
      const delivered = yield* deliverCaptured();
      const conversation = yield* hostConversation(opener.id);
      const anchor = yield* mirrored(opener.id);
      const placed = yield* mirrored(answer.id);

      expect(outcomesOf(delivered, Events.ThreadCreate)).toEqual([
        ApplyOutcome.skipped({ reason: "standalone_thread" }),
      ]);
      expect(conversation.title).toEqual(textDocument("Release checklist"));
      expect(anchor.discord).toMatchObject({ chatThreadId: thread.id, chatAnchorId: opener.id });
      expect(placed.object.rootObjectId).toBe(anchor.object.id);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("mirrors edits, deletes and a deleted forum post", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("ideas");
      const post = yield* emulator.createPost({
        as: people.grace.id,
        channelId: channel.id,
        name: "Dark mode",
        content: "Could we add dark mode?",
      });
      const reply = yield* emulator.post({
        as: people.linus.id,
        channelId: post.thread.id,
        content: "Yes please",
      });

      yield* deliverCaptured();
      yield* TestClock.adjust("1 minute");
      yield* emulator.edit({
        channelId: post.thread.id,
        messageId: post.message.id,
        content: "Could we add a dark theme?",
      });
      yield* emulator.remove({ channelId: post.thread.id, messageId: reply.id });

      const changes = yield* deliverCaptured();
      const edited = yield* hostConversation(post.message.id);
      const removed = yield* mirrored(reply.id);

      yield* emulator.deleteChannel(post.thread.id);

      const deletion = yield* deliverCaptured();
      const retracted = yield* mirrored(post.message.id);

      expect(Array.map(changes, ({ outcome }) => outcome)).toEqual([
        ApplyOutcome.delivered(),
        ApplyOutcome.delivered(),
      ]);
      expect(edited.content).toEqual(textDocument("Could we add a dark theme?"));
      expect(removed.object.retractedAt).not.toBeNull();
      expect(removed.host.state).toBe("retracted");
      expect(outcomesOf(deletion, Events.ThreadDelete)).toEqual([ApplyOutcome.delivered()]);
      expect(retracted.object.retractedAt).not.toBeNull();
      expect(retracted.host.state).toBe("retracted");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("mirrors unicode and same-name custom reactions and clears them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, guild, people } = yield* setup("launch");
      const party = yield* db.customEmoji.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          name: "party",
          activeName: "party",
          image: "emoji/party.png",
        },
      });
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipped.",
      });

      yield* deliverCaptured();
      yield* emulator.react({
        as: people.linus.id,
        channelId: channel.id,
        messageId: message.id,
        emoji: "👍",
      });
      yield* emulator.react({
        as: people.linus.id,
        channelId: channel.id,
        messageId: message.id,
        emoji: "party:1400000000000000001",
      });
      yield* emulator.react({
        as: people.linus.id,
        channelId: channel.id,
        messageId: message.id,
        emoji: "unknown:1400000000000000002",
      });

      const added = yield* deliverCaptured();
      const conversation = yield* hostConversation(message.id);
      const rows = yield* db.teamMessageBoardPostReaction.findMany({
        where: { postId: conversation.id },
        orderBy: { emoji: "asc" },
        select: { emoji: true, actor: { select: { externalUserId: true } } },
      });

      yield* emulator.unreact({
        as: people.linus.id,
        channelId: channel.id,
        messageId: message.id,
        emoji: "👍",
      });

      const removed = yield* deliverCaptured();
      const remaining = yield* db.teamMessageBoardPostReaction.findMany({
        where: { postId: conversation.id },
        select: { emoji: true },
      });

      yield* enqueue({
        type: Events.MessageReactionRemoveAll,
        data: { channel_id: channel.id, message_id: message.id, guild_id: guild.id },
      });

      const cleared = yield* deliverCaptured();
      const left = yield* db.teamMessageBoardPostReaction.count({
        where: { postId: conversation.id },
      });

      expect(Array.map(added, ({ outcome }) => outcome)).toEqual([
        ApplyOutcome.delivered(),
        ApplyOutcome.delivered(),
        ApplyOutcome.skipped({ reason: "custom_emoji" }),
      ]);
      expect(rows).toEqual([
        { emoji: customReactionKey(party.id), actor: { externalUserId: people.linus.id } },
        { emoji: "👍", actor: { externalUserId: people.linus.id } },
      ]);
      expect(Array.map(removed, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
      expect(remaining).toEqual([{ emoji: customReactionKey(party.id) }]);
      expect(Array.map(cleared, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
      expect(left).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("copies attachments and links files that are too large", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Mockups attached",
        uploads: [
          { filename: "plan.png", contentType: Option.some("image/png"), size: 4 },
          {
            filename: "mockups.pdf",
            contentType: Option.some("application/pdf"),
            size: LARGE_FILE_BYTES,
          },
        ],
      });

      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);
      const uploads = yield* db.fileUpload.findMany({
        where: { locationId: conversation.id },
        select: { fileName: true, status: true, uploadLocation: true, fileSize: true },
      });
      const nodes = conversation.content.content ?? [];

      expect(uploads).toEqual([
        { fileName: "plan.png", status: "Uploaded", uploadLocation: "Post", fileSize: 4 },
      ]);
      expect(Array.map(nodes, ({ type }) => type)).toEqual(["paragraph", "image", "paragraph"]);
      expect(JSON.stringify(nodes[2])).toContain("mockups.pdf is too large to copy.");
      expect(JSON.stringify(nodes[2])).toContain(
        `https://discord.com/channels/${channel.guildId}/${channel.id}/${message.id}`,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips echoes of Reintersect forum posts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("ideas");
      const post = yield* emulator.createPost({
        as: people.grace.id,
        channelId: channel.id,
        name: "From Reintersect",
        content: "Mirrored out",
      });

      yield* db.connectObject.create({
        data: {
          connectionId: CONNECTION_ID,
          originPeerId: HOST_PEER_ID,
          kind: "post",
          originRowId: "host-post",
          replicas: {
            create: {
              peerId: DISCORD_PEER_ID,
              chatMessageId: post.message.id,
              chatAnchorId: post.message.id,
              chatThreadId: post.thread.id,
            },
          },
        },
      });

      const delivered = yield* deliverCaptured();
      const objects = yield* db.connectObject.count({ where: { originPeerId: DISCORD_PEER_ID } });

      expect(Array.map(delivered, ({ outcome }) => outcome)).toEqual([
        ApplyOutcome.skipped({ reason: "echo" }),
        ApplyOutcome.skipped({ reason: "echo" }),
      ]);
      expect(objects).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pauses on a rate-limited follow reaction and reacts on the retry", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;
      const { dispatches } = yield* Captured;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipping on Thursday.",
      });
      const [created] = yield* Ref.getAndSet(dispatches, []);
      const [delivery] = yield* ingested(Option.getOrThrow(Option.fromNullable(created)));
      const pending = Option.getOrThrow(Option.fromNullable(delivery));

      yield* emulator.failNext({ status: 429, retryAfterSeconds: 120, path: /\/reactions\// });

      const limited = yield* Effect.exit(applyDelivery(pending));
      const retried = yield* applyDelivery(pending);
      const { discord } = yield* mirrored(message.id);
      const reactions = yield* emulator.reactions(channel.id, message.id);
      const conversations = yield* db.connectObject.count({
        where: { originPeerId: DISCORD_PEER_ID },
      });

      expect(limited).toEqual(
        Exit.fail(new ConnectApplyRateLimitedError({ retryAfterMs: DISCORD_RETRY_AFTER_MS })),
      );
      expect(retried).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(discord.burstState?.acknowledged).toBe(true);
      expect(Array.map(reactions, ({ emoji }) => emoji.name)).toEqual(["👀"]);
      expect(conversations).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );
});

const titleCompletion = (title: string) =>
  new Response(
    JSON.stringify({
      id: "gen-title",
      model: "openai/gpt-6-luna",
      object: "chat.completion",
      created: 1_700_000_000,
      choices: [
        {
          index: 0,
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify({ title }) },
        },
      ],
      usage: { prompt_tokens: 300, completion_tokens: 10, total_tokens: 310 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const scriptedTitles = (titles: ReadonlyArray<string>) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.map(Ref.make(0), (sent) =>
      HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
        Effect.map(
          Ref.getAndUpdate(sent, (count) => count + 1),
          (count) =>
            HttpClientResponse.fromWeb(
              request,
              titleCompletion(titles[Math.min(count, titles.length - 1)] ?? ""),
            ),
        ),
      ),
    ),
  );

const titleLayer = (titles: ReadonlyArray<string>) =>
  Layer.mergeAll(
    OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(scriptedTitles(titles)),
    ),
    AiObservabilityTestLayer,
    Layer.succeed(SearchSyncScheduler, {
      scheduleAgentConversationMessagesSync: () => Effect.void,
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: () => Effect.void,
      scheduleMemoriesSync: () => Effect.void,
      scheduleAssetSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
    }),
  );

describe("connect-discord-title", () => {
  it.effect("replaces a provisional title the model only repeated with a real one", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "testing the connect bridge",
      });

      yield* deliverCaptured();

      const provisional = yield* hostConversation(message.id);
      const { object } = yield* mirrored(message.id);
      const scheduled = yield* titleJobs;

      yield* TestClock.adjust("3 minutes");
      yield* ConnectDiscordTitle.run({ objectId: object.id }, Option.none());

      const titled = yield* hostConversation(message.id);
      const { discord } = yield* mirrored(message.id);
      const generations = yield* Effect.flatMap(
        PosthogTest,
        (posthog) => posthog.getCapturedAiEvents,
      );

      expect(scheduled).toMatchObject([{ payload: { objectId: object.id } }]);
      expect(provisional.title).toEqual(textDocument("testing the connect bridge"));
      expect(titled.title).toEqual(textDocument("connect bridge smoke test"));
      expect(discord.burstState).toMatchObject({
        title: "connect bridge smoke test",
        titled: true,
      });
      expect(generations).toHaveLength(2);
      expect(generations[0]?.properties).not.toHaveProperty("$ai_input");
      expect(generations[0]?.properties).not.toHaveProperty("$ai_output_choices");
      expect(generations[1]?.properties).not.toHaveProperty("$ai_input");
      expect(generations[1]?.properties).not.toHaveProperty("$ai_output_choices");
    }).pipe(
      Effect.provide(
        Layer.merge(
          testLayer,
          titleLayer(["testing the connect bridge", "connect bridge smoke test"]),
        ),
      ),
    ),
  );
});

const OutboundLayer = DiscordApplier.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(LinkFetcher.Default.pipe(Layer.provide(CdnLayer))),
  Layer.provideMerge(DiscordEncryptionTestLayer),
  Layer.provideMerge(testLayer),
);

const GatewayLayers = Layer.mergeAll(
  DiscordGuildCache.Default,
  DiscordConnectedPeers.Default,
  DiscordRosterHooksNoop,
);

const connectWebhook = (channelId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const discord = yield* DiscordConnect;
    const encryption = yield* AgentEnvironmentEncryption;

    const webhook = yield* discord.createWebhook({ channelId, name: DISCORD_CONNECT_WEBHOOK_NAME });
    const webhookTokenEnvelope = yield* encryption.encryptDiscordConnectWebhookToken({
      peerId: DISCORD_PEER_ID,
      token: webhook.token,
    });

    yield* db.connectChatPeerSecret.create({
      data: { peerId: DISCORD_PEER_ID, webhookId: webhook.id, webhookTokenEnvelope },
    });
  });

const replyFromReintersect = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;
    const applier = yield* DiscordApplier;

    const { commentId } = yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writer.appendReply({
            tx,
            postId,
            authorActorId: BRUNO_MEMBER_ID,
            content: textDocument("On it from Reintersect."),
            createdAt: new Date(NOW),
          }),
        ),
      ),
    );
    const delivery = yield* db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId: commentId, targetPeerId: DISCORD_PEER_ID, op: "insert" },
    });
    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: DISCORD_PEER_ID },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

describe("Discord threads on burst members", () => {
  it.effect("replies from Reintersect into a thread started on a later burst message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const first = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipping on Thursday.",
      });
      const second = yield* emulator.post({
        as: people.linus.id,
        channelId: channel.id,
        content: "Works for me.",
      });
      const thread = yield* emulator.startThread({
        as: people.linus.id,
        channelId: channel.id,
        messageId: second.id,
        name: "Thursday",
      });

      yield* deliverCaptured();
      yield* connectWebhook(channel.id);

      const conversation = yield* hostConversation(first.id);
      const outcome = yield* replyFromReintersect(conversation.id);
      const threads = yield* emulator.threads(channel.id);
      const inThread = yield* emulator.webhookMessages(thread.id);
      const anchor = yield* mirrored(first.id);
      const member = yield* mirrored(second.id);

      yield* runDiscordCatchUp(SELF).pipe(Effect.provide(GatewayLayers));

      const rechecks = Array.filter(
        Array.map(yield* emulator.requests, ({ method, path }) => `${method} ${path}`),
        (request) => request.endsWith(`/messages/${first.id}`),
      );
      const deleted = yield* db.connectChatEvent.count({
        where: { id: { in: [`d:delete:${first.id}`, `d:delete:${second.id}`] } },
      });
      const afterCatchUp = yield* mirrored(first.id);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(thread.id).toBe(second.id);
      expect(Array.map(threads, ({ id }) => id)).toEqual([thread.id]);
      expect(
        Array.map(inThread, ({ content }) => content.includes("On it from Reintersect.")),
      ).toEqual([true]);
      expect(anchor.discord.chatThreadId).toBeNull();
      expect(member.discord.chatThreadId).toBe(thread.id);
      expect(rechecks).toEqual([`GET /channels/${channel.id}/messages/${first.id}`]);
      expect(deleted).toBe(0);
      expect(afterCatchUp.object.retractedAt).toBeNull();
      expect(afterCatchUp.host.state).toBe("live");
    }).pipe(Effect.provide(OutboundLayer)),
  );
});

describe("Discord channel mentions", () => {
  it.effect("names only channels everyone in the server can see", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, guild, bot, people, channels } = yield* setup("launch");
      const elsewhere = yield* emulator.seedGuild({ name: "Elsewhere", ownerId: people.ada.id });

      yield* emulator.installBot({ guildId: elsewhere.id });

      const payroll = yield* emulator.seedChannel({ guildId: elsewhere.id, name: "payroll" });
      const release = yield* emulator.seedThread({
        parentId: channel.id,
        name: "release",
        ownerId: people.grace.id,
      });

      yield* emulator.setOverwrites({
        channelId: channels.secret.id,
        overwrites: [
          { id: guild.id, type: "role", deny: DiscordApi.PermissionFlagsBits.ViewChannel },
          { id: bot.userId, type: "member", allow: DiscordApi.PermissionFlagsBits.ViewChannel },
        ],
      });

      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: `see <#${channels.news.id}> <#${channels.secret.id}> <#${payroll.id}> <#${channel.id}> <#${release.id}>`,
      });

      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);

      const [paragraph] = conversation.content.content ?? [];

      expect(Array.map(paragraph?.content ?? [], ({ text }) => text).join("")).toBe(
        "see #news #channel #channel #launch #release",
      );
    }).pipe(Effect.provide(testLayer)),
  );
});

const hostChatMessages = Effect.flatMap(PrismaService, (db) =>
  db.circleStreamEntry
    .findMany({
      where: { teamId: HOST_TEAM_ID, kind: "message" },
      orderBy: { id: "asc" },
      select: {
        message: { select: { id: true, postId: true, filing: true, replyToMessageId: true } },
      },
    })
    .pipe(Effect.map(Array.filterMap(({ message }) => Option.fromNullable(message)))),
);

describe("DiscordOriginApplier in a chat circle", () => {
  it.effect("mirrors a Discord message as an unfiled chat message with no burst follow-up", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipping on Thursday. Anyone around?",
      });
      const delivered = yield* deliverCaptured();
      const { object, discord, host } = yield* mirrored(message.id);
      const posts = yield* db.teamMessageBoardPost.count({ where: { teamId: HOST_TEAM_ID } });

      expect(Array.map(delivered, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
      expect(object).toMatchObject({ kind: "message", rootObjectId: null });
      expect(discord).toMatchObject({ chatMessageId: message.id, burstState: null });
      expect(yield* hostChatMessages).toEqual([
        { id: host.commentId, postId: null, filing: "pending", replyToMessageId: null },
      ]);
      expect(posts).toBe(0);
      expect(yield* emulator.reactions(channel.id, message.id)).toEqual([]);
      expect(yield* titleJobs).toEqual([]);
    }).pipe(Effect.provide(chatTestLayer)),
  );

  it.effect("maps an inline reply to a reply and a thread to its root's conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const first = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Shipping on Thursday.",
      });

      yield* deliverCaptured();

      const inline = yield* emulator.post({
        as: people.linus.id,
        channelId: channel.id,
        content: "Still on?",
        replyToId: first.id,
      });

      yield* deliverCaptured();

      const root = yield* mirrored(first.id);
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          id: "discord-chat-conversation",
          title: textDocument("Thursday ship"),
          content: textDocument(""),
          teamId: HOST_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          fromChat: true,
        },
        select: { id: true },
      });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: root.host.commentId ?? "" },
        data: { postId: post.id, filing: "machine" },
      });

      const thread = yield* emulator.startThread({
        as: people.linus.id,
        channelId: channel.id,
        messageId: first.id,
        name: "Thursday",
      });
      const inThread = yield* emulator.post({
        as: people.grace.id,
        channelId: thread.id,
        content: "Yes, still on.",
      });

      yield* deliverCaptured();

      const [rootMessage, inlineMessage, threadMessage] = yield* hostChatMessages;
      const inlineReplica = yield* mirrored(inline.id);
      const threadReplica = yield* mirrored(inThread.id);

      expect(rootMessage).toMatchObject({ postId: post.id, filing: "explicit" });
      expect(inlineMessage).toMatchObject({
        id: inlineReplica.host.commentId,
        postId: null,
        filing: "pending",
        replyToMessageId: root.host.commentId,
      });
      expect(threadMessage).toMatchObject({
        id: threadReplica.host.commentId,
        postId: post.id,
        filing: "explicit",
        replyToMessageId: root.host.commentId,
      });
      expect(threadReplica.discord).toMatchObject({
        chatThreadId: thread.id,
        chatAnchorId: first.id,
      });
    }).pipe(Effect.provide(chatTestLayer)),
  );
});

const reshapePosted = (fields: { readonly [field: string]: unknown }) =>
  Effect.flatMap(Captured, ({ dispatches }) =>
    Ref.update(dispatches, (pending) =>
      Array.map(pending, (dispatch) =>
        dispatch.type === Events.MessageCreate && Predicate.isRecord(dispatch.data)
          ? { ...dispatch, data: { ...dispatch.data, ...fields } }
          : dispatch,
      ),
    ),
  );

const discordUrl = (channel: EmulatedDiscordChannel, messageId: string) =>
  `https://discord.com/channels/${channel.guildId}/${channel.id}/${messageId}`;

const openOnDiscord = (href: string, sentence: string, action = "Open it on Discord.") =>
  noticeLine({ sentence, action, href: Option.some(href) });

const forwardedAttachment = (id: string) => ({
  id,
  filename: "plan.png",
  size: 4,
  content_type: "image/png",
  url: `${CDN}/attachments/1/${id}/plan.png`,
});

describe("DiscordOriginApplier readable messages", () => {
  it.effect(
    "refreshes late GIF previews without losing captions or retaining removed previews",
    () =>
      Effect.gen(function* () {
        const emulator = yield* DiscordEmulator;
        const { dispatches } = yield* Captured;

        const { channel, people } = yield* setup("launch");
        const content = "Hello from Discord";
        const message = yield* emulator.post({
          as: people.grace.id,
          channelId: channel.id,
          content,
        });

        yield* deliverCaptured();
        const embeds = [
          { type: "gifv", thumbnail: { url: "https://static.klipy.com/greeting.webp" } },
        ];
        yield* emulator.edit({ channelId: channel.id, messageId: message.id, content, embeds });
        yield* Ref.set(dispatches, [
          {
            type: Events.MessageUpdate,
            data: { id: message.id, channel_id: channel.id, embeds },
          },
        ]);
        const refreshed = yield* deliverCaptured();
        const conversation = yield* hostConversation(message.id);

        expect(Array.map(refreshed, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
        expect(conversation.content).toEqual(
          documentNode([
            paragraphNode([textNode(content)]),
            { type: "image", attrs: { src: "https://static.klipy.com/greeting.webp", alt: "" } },
          ]),
        );

        yield* emulator.edit({ channelId: channel.id, messageId: message.id, content, embeds: [] });
        yield* Ref.set(dispatches, [
          {
            type: Events.MessageUpdate,
            data: { id: message.id, channel_id: channel.id, embeds: [] },
          },
        ]);
        yield* deliverCaptured();
        expect((yield* hostConversation(message.id)).content).toEqual(textDocument(content));
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("ignores an embed refresh for a message that was never mirrored", () =>
    Effect.gen(function* () {
      const { channel } = yield* setup("launch");

      yield* enqueue({
        type: Events.MessageUpdate,
        data: { id: "1300000000000000999", channel_id: channel.id, embeds: [] },
      });
      const delivered = yield* deliverCaptured();

      expect(Array.map(delivered, ({ outcome }) => outcome)).toEqual([
        ApplyOutcome.skipped({ reason: "not_mirrored" }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("persists a GIF embed as an inline image instead of a provider link", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "https://klipy.com/gifs/greetings-PSr",
      });

      yield* reshapePosted({
        embeds: [
          {
            type: "gifv",
            url: "https://klipy.com/gifs/greetings-PSr",
            title: "Greetings",
            thumbnail: { url: "https://static.klipy.com/greeting.webp" },
          },
        ],
      });
      yield* deliverCaptured();
      const conversation = yield* hostConversation(message.id);

      expect(conversation.content).toEqual(
        documentNode([
          {
            type: "image",
            attrs: {
              src: "https://static.klipy.com/greeting.webp",
              alt: "Greetings",
            },
          },
        ]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in for a message that is only an embed, named by its title", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });

      yield* reshapePosted({
        content: "",
        embeds: [{ type: "rich", title: "Launch checklist", url: "https://example.com/list" }],
      });

      const delivered = yield* deliverCaptured();
      const conversation = yield* hostConversation(message.id);

      expect(Array.map(delivered, ({ outcome }) => outcome)).toEqual([ApplyOutcome.delivered()]);
      expect(conversation.content).toEqual(
        documentNode([
          openOnDiscord(discordUrl(channel, message.id), "Shared “Launch checklist”."),
        ]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names a sticker sent on its own", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });

      yield* reshapePosted({ content: "", sticker_items: [{ id: "1", name: "Wave" }] });
      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);

      expect(conversation.content).toEqual(textDocument("Sticker: Wave"));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("shows a poll with a link to vote on Discord", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });

      yield* reshapePosted({
        content: "",
        poll: {
          question: { text: "Ship on Friday?" },
          answers: [
            { answer_id: 1, poll_media: { text: "Yes" } },
            { answer_id: 2, poll_media: { text: "No" } },
          ],
        },
      });
      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);
      const nodes = conversation.content.content ?? [];

      expect(Array.map(nodes, ({ type }) => type)).toEqual([
        "paragraph",
        "bulletList",
        "paragraph",
      ]);
      expect(Array.last(nodes)).toEqual(
        Option.some(
          openOnDiscord(discordUrl(channel, message.id), "This is a poll.", "Vote on Discord."),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("quotes a forwarded message and says how many files came with it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });

      yield* reshapePosted({
        content: "",
        message_reference: { type: 1, message_id: "1", channel_id: channel.id },
        message_snapshots: [
          {
            message: {
              content: "Shipping on Thursday.",
              attachments: [forwardedAttachment("8"), forwardedAttachment("9")],
            },
          },
        ],
      });
      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);
      const uploads = yield* db.fileUpload.count({ where: { locationId: conversation.id } });

      expect(conversation.content).toEqual(
        documentNode([
          paragraphNode([textNode("Forwarded a message.")]),
          { type: "blockquote", content: [paragraphNode([textNode("Shipping on Thursday.")])] },
          fileLine(
            "Forwarded with 2 attachments. Open it on Discord.",
            Option.some(discordUrl(channel, message.id)),
          ),
        ]),
      );
      expect(uploads).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("links a forward that is only files, with no row left empty", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });

      yield* reshapePosted({
        content: "",
        message_reference: { type: 1, message_id: "1", channel_id: channel.id },
        message_snapshots: [{ message: { content: "", attachments: [forwardedAttachment("8")] } }],
      });
      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);

      expect(conversation.content).toEqual(
        documentNode([
          fileLine(
            "Forwarded with 1 attachment. Open it on Discord.",
            Option.some(discordUrl(channel, message.id)),
          ),
        ]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hides spoilers, leaves a spoiler image on Discord and keeps its line on edit", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "the answer is ||42||",
        uploads: [{ filename: "SPOILER_art.png", contentType: Option.some("image/png"), size: 4 }],
      });
      const href = discordUrl(channel, message.id);
      const image = fileLine("A spoiler image. Open it on Discord.", Option.some(href));

      yield* deliverCaptured();

      const posted = yield* hostConversation(message.id);
      const uploads = yield* db.fileUpload.count({ where: { locationId: posted.id } });

      expect(posted.content).toEqual(
        documentNode([
          paragraphNode([textNode("the answer is "), textNode("(spoiler)")]),
          openOnDiscord(href, "Part of this message is hidden as a spoiler."),
          image,
        ]),
      );
      expect(uploads).toBe(0);

      yield* TestClock.adjust("1 minute");
      yield* emulator.edit({
        channelId: channel.id,
        messageId: message.id,
        content: "the answer is 42",
      });
      yield* deliverCaptured();

      const edited = yield* hostConversation(message.id);

      expect(edited.content).toEqual(
        documentNode([paragraphNode([textNode("the answer is 42")]), image]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("counts several spoiler attachments in one line after the copied file", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Launch art",
        uploads: [
          { filename: "SPOILER_one.png", contentType: Option.some("image/png"), size: 4 },
          { filename: "plan.png", contentType: Option.some("image/png"), size: 4 },
          { filename: "SPOILER_two.mov", contentType: Option.some("application/pdf"), size: 4 },
        ],
      });

      yield* deliverCaptured();

      const conversation = yield* hostConversation(message.id);
      const nodes = conversation.content.content ?? [];
      const uploads = yield* db.fileUpload.findMany({
        where: { locationId: conversation.id },
        select: { fileName: true },
      });

      expect(uploads).toEqual([{ fileName: "plan.png" }]);
      expect(Array.map(nodes, ({ type }) => type)).toEqual(["paragraph", "image", "paragraph"]);
      expect(Array.last(nodes)).toEqual(
        Option.some(
          fileLine(
            "2 spoiler attachments. Open it on Discord.",
            Option.some(discordUrl(channel, message.id)),
          ),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in for an empty message in a chat circle until an edit gives it words", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setup("launch");
      const message = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "placeholder",
      });
      const chatMessage = Effect.gen(function* () {
        const { host } = yield* mirrored(message.id);
        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: host.commentId ?? "" },
          select: { content: true },
        });

        return stored.content;
      });

      yield* reshapePosted({ content: "" });
      yield* deliverCaptured();

      expect(yield* chatMessage).toEqual(
        documentNode([
          openOnDiscord(
            discordUrl(channel, message.id),
            "A Discord message Reintersect can't show.",
          ),
        ]),
      );

      yield* TestClock.adjust("1 minute");
      yield* emulator.edit({
        channelId: channel.id,
        messageId: message.id,
        content: "Here is the checklist",
      });
      yield* deliverCaptured();

      expect(yield* chatMessage).toEqual(textDocument("Here is the checklist"));
    }).pipe(Effect.provide(chatTestLayer)),
  );
});
