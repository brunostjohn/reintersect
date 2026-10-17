import type {
  ConnectChatChannelKind,
  ConnectDelivery,
  ConnectOp,
  Prisma,
} from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  AgentEnvironmentEncryption,
  DiscordConnect,
  LinkFetcher,
} from "@reintersect/effect/services";
import {
  DiscordEmulatorTestLayer,
  seedDiscordEmulatorGuild,
} from "@reintersect/effect/test/discordEmulator";
import { markConnectApply } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { DiscordApplier } from "#connect/discord/applier";
import { DISCORD_CONNECT_WEBHOOK_NAME } from "#connect/discord/types";

export const DISCORD_TEST_NOW = Date.parse("2026-10-04T12:00:00.000Z");

export const CONNECTION_ID = "discord-connection";

export const HOST_PEER_ID = "discord-host";

export const DISCORD_PEER_ID = "discord-peer";

export const HOST_TEAM_ID = "discord-team";

export const INSTALLATION_ID = "discord-installation";

const minutesAgo = (minutes: number) => new Date(DISCORD_TEST_NOW - minutes * 60_000);

export const DiscordEncryptionTestLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

export const DiscordDeliveryTestLayer = DiscordApplier.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      DiscordEmulatorTestLayer,
      DiscordEncryptionTestLayer,
      LinkFetcher.Default.pipe(
        Layer.provideMerge(
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.make((request) =>
              Effect.succeed(
                HttpClientResponse.fromWeb(request, new Response(null, { status: 404 })),
              ),
            ),
          ),
        ),
      ),
    ),
  ),
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

type SeededChannel = "launch" | "news" | "ideas" | "triage";

const CHANNEL_KINDS: Readonly<Record<SeededChannel, ConnectChatChannelKind>> = {
  launch: "text",
  news: "announcement",
  ideas: "forum",
  triage: "forum",
};

export const setupDiscordConnection = (channelName: SeededChannel = "launch") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const discord = yield* DiscordConnect;
    const encryption = yield* AgentEnvironmentEncryption;

    yield* TestClock.setTime(DISCORD_TEST_NOW);

    const seeded = yield* seedDiscordEmulatorGuild;
    const channel = seeded.channels[channelName];
    const defaultTagId = Option.getOrNull(
      Option.filter(
        Option.map(Array.head(channel.availableTags), ({ id }) => id),
        () => channelName === "triage",
      ),
    );
    const webhook = yield* discord.createWebhook({
      channelId: channel.id,
      name: DISCORD_CONNECT_WEBHOOK_NAME,
    });
    const webhookTokenEnvelope = yield* encryption.encryptDiscordConnectWebhookToken({
      peerId: DISCORD_PEER_ID,
      token: webhook.token,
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
    yield* db.connectChatInstallation.create({
      data: {
        provider: "discord",
        id: INSTALLATION_ID,
        organizationId: REINTERSECT_ORG_ID,
        externalWorkspaceId: seeded.guild.id,
        externalWorkspaceName: seeded.guild.name,
        appId: seeded.bot.userId,
        botUserId: seeded.bot.userId,
        installedByExternalUserId: seeded.people.ada.id,
        status: "active",
      },
    });
    yield* db.teamConnection.create({
      data: {
        id: CONNECTION_ID,
        status: "active",
        hostPeerId: HOST_PEER_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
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
          chatChannelKind: CHANNEL_KINDS[channelName],
          chatDefaultTagId: defaultTagId,
          displayName: `#${channel.name}`,
        },
      ],
    });
    yield* db.connectChatPeerSecret.create({
      data: { peerId: DISCORD_PEER_ID, webhookId: webhook.id, webhookTokenEnvelope },
    });

    return { ...seeded, channel, webhook, defaultTagId };
  });

const inTransaction = <A, E, R>(write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

export interface SourcePostOptions {
  readonly text: string;
  readonly title?: string;
  readonly content?: JSONContent;
  readonly authorActorId?: string;
}

export const createSourcePost = ({
  text,
  title = "Launch plan",
  content = textDocument(text),
  authorActorId = BRUNO_MEMBER_ID,
}: SourcePostOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: HOST_TEAM_ID,
        authorActorId,
        title: textDocument(title),
        content,
        createdAt: minutesAgo(30),
      }),
    );
  });

export interface SourceReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly content?: JSONContent;
  readonly authorActorId?: string;
  readonly repliesToId?: string;
}

export const appendSourceReply = ({
  text,
  content = textDocument(text),
  authorActorId = BRUNO_MEMBER_ID,
  ...options
}: SourceReplyOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendReply({
        tx,
        authorActorId,
        content,
        createdAt: minutesAgo(10),
        ...options,
      }),
    );
  });

export interface SourceMessageOptions {
  readonly text: string;
  readonly content?: JSONContent;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

export const appendSourceMessage = ({
  text,
  content = textDocument(text),
  postId,
  replyToMessageId,
}: SourceMessageOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    const createdAt = minutesAgo(5);

    return yield* inTransaction((tx) =>
      writer.appendChatMessage({
        tx,
        teamId: HOST_TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        content,
        createdAt,
        eventId: createUlid(createdAt.getTime()),
        postId: postId ?? null,
        replyToMessageId: replyToMessageId ?? null,
      }),
    );
  });

export const deliveryFor = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, targetPeerId: DISCORD_PEER_ID },
      orderBy: { id: "desc" },
    }),
  );

export const applyDiscord = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* DiscordApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.targetPeerId },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

export const deliverToDiscord = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(deliveryFor(sourceRowId, op), applyDiscord);

export const discordReplicaFor = (originRowId: string, originPeerId = HOST_PEER_ID) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: { originPeerId_originRowId: { originPeerId, originRowId } },
      select: { id: true, retractedAt: true, rootObjectId: true, parentObjectId: true },
    });
    const replica = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId: object.id, peerId: DISCORD_PEER_ID } },
    });

    return { object, replica };
  });

export interface DiscordOriginPostOptions {
  readonly messageId: string;
  readonly authorUserId: string;
  readonly authorName: string;
  readonly text: string;
}

export interface DiscordOriginMessageOptions {
  readonly messageId: string;
  readonly authorUserId: string;
  readonly authorName: string;
}

export const createDiscordOriginMessage = ({
  messageId,
  authorUserId,
  authorName,
}: DiscordOriginMessageOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;

    const actor = yield* db.actor.create({
      data: {
        kind: "external",
        displayName: authorName,
        sourcePeerId: DISCORD_PEER_ID,
        externalUserId: authorUserId,
        externalWorkspaceName: "Acme",
      },
      select: { id: true },
    });
    const createdAt = minutesAgo(20);
    const message = yield* inTransaction((tx) =>
      markConnectApply.pipe(
        Effect.zipRight(
          writer.appendChatMessage({
            tx,
            teamId: HOST_TEAM_ID,
            authorActorId: actor.id,
            content: textDocument("From Discord"),
            createdAt,
            eventId: createUlid(createdAt.getTime()),
            postId: null,
            replyToMessageId: null,
          }),
        ),
      ),
    );
    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: DISCORD_PEER_ID,
        originRowId: messageId,
        kind: "message",
      },
      select: { id: true },
    });

    yield* db.connectReplica.createMany({
      data: [
        {
          objectId: object.id,
          peerId: DISCORD_PEER_ID,
          chatMessageId: messageId,
          chatAnchorId: messageId,
        },
        { objectId: object.id, peerId: HOST_PEER_ID, commentId: message.commentId },
      ],
    });

    return { commentId: message.commentId, actorId: actor.id };
  });

export const createDiscordOriginPost = ({
  messageId,
  authorUserId,
  authorName,
  text,
}: DiscordOriginPostOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const actor = yield* db.actor.create({
      data: {
        kind: "external",
        displayName: authorName,
        sourcePeerId: DISCORD_PEER_ID,
        externalUserId: authorUserId,
        externalWorkspaceName: "Acme",
      },
      select: { id: true },
    });
    const { postId } = yield* createSourcePost({ text, authorActorId: actor.id });
    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: DISCORD_PEER_ID,
        originRowId: messageId,
        kind: "post",
      },
      select: { id: true },
    });

    yield* db.connectReplica.createMany({
      data: [
        {
          objectId: object.id,
          peerId: DISCORD_PEER_ID,
          chatMessageId: messageId,
          chatAnchorId: messageId,
        },
        { objectId: object.id, peerId: HOST_PEER_ID, postId },
      ],
    });

    return { postId, actorId: actor.id, objectId: object.id };
  });
