import type { ChatPeerPlan } from "#connect/chat/types";
import type { ChosenDiscordChannel, DiscordConnectInstallation } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectDiscordChannelUnavailableError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { retireReplacedChatPeers } from "#connect/chat/activation";
import { DbError } from "#errors/index";

const dbFailure = (message: string) => () => new DbError({ message });

export interface ActivateDiscordPeerOptions {
  readonly connectionId: string;
  readonly plan: ChatPeerPlan;
  readonly installation: DiscordConnectInstallation;
  readonly channel: ChosenDiscordChannel;
  readonly webhook: { readonly id: string; readonly tokenEnvelope: string };
  readonly now: Date;
}

export const activateDiscordPeer = Effect.fn("connect.discord.activatePeer")(function* ({
  connectionId,
  plan,
  installation,
  channel,
  webhook,
  now,
}: ActivateDiscordPeerOptions) {
  const db = yield* PrismaService;

  const replaced = yield* retireReplacedChatPeers({ replaced: plan.replaced, now });
  const fields = {
    displayName: installation.externalWorkspaceName,
    avatarUrl: installation.externalWorkspaceIconUrl,
    chatInstallationId: installation.id,
    chatChannelName: channel.name,
    chatChannelKind: channel.kind,
    chatDefaultTagId: Option.getOrNull(channel.defaultTagId),
  };

  if (plan.resume) {
    const { count } = yield* db.teamConnectionPeer
      .updateMany({
        where: { id: plan.peerId, status: "paused" },
        data: { status: "active", statusReason: null, pausedUntil: null, ...fields },
      })
      .pipe(Effect.mapError(dbFailure("Failed to resume the Discord peer")));

    if (count === 0) return yield* new ConnectAlreadyConnectedError();
  } else {
    const holder = yield* db.teamConnectionPeer
      .findFirst({
        where: {
          chatInstallation: {
            provider: "discord",
            externalWorkspaceId: installation.externalWorkspaceId,
            appId: installation.appId,
          },
          chatChannelId: channel.id,
          status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        },
        select: { id: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to check the Discord channel")));

    if (holder !== null) {
      return yield* new ConnectDiscordChannelUnavailableError({ reason: "connected_elsewhere" });
    }

    const created = yield* db.teamConnectionPeer
      .create({
        data: {
          id: plan.peerId,
          connectionId,
          kind: "discord",
          role: "peer",
          status: "active",
          chatChannelId: channel.id,
          backfill: "none",
          joinedAt: now,
          ...fields,
        },
      })
      .pipe(
        Effect.as(true),
        Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(false)),
        Effect.mapError(dbFailure("Failed to add the Discord peer")),
      );

    if (!created) {
      return yield* new ConnectDiscordChannelUnavailableError({ reason: "connected_elsewhere" });
    }
  }

  yield* db.connectChatPeerSecret
    .upsert({
      where: { peerId: plan.peerId },
      create: {
        peerId: plan.peerId,
        webhookId: webhook.id,
        webhookTokenEnvelope: webhook.tokenEnvelope,
        rotatedAt: now,
      },
      update: {
        webhookId: webhook.id,
        webhookTokenEnvelope: webhook.tokenEnvelope,
        rotatedAt: now,
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to store the Discord webhook")));

  return { peerId: plan.peerId, resumed: plan.resume, replaced };
});
