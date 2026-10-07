import type { DiscordWebhook } from "@reintersect/effect/services";
import type { DiscordDeliveryContext } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { DiscordRequestError } from "@reintersect/effect/errors";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import {
  AgentEnvironmentEncryption,
  DiscordConnect,
  isDiscordUnknownWebhook,
} from "@reintersect/effect/services";
import { freezeRoster, revokeChatInstallation } from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option } from "effect";
import { retireOpenDiscordCallCards } from "#connect/discord/calls";
import { ignoreDiscordFailure } from "#connect/discord/failures";
import { DISCORD_CONNECT_WEBHOOK_NAME } from "#connect/discord/types";
import { ConnectApplyPeerTerminalError } from "#connect/types";

const RELEASED_REASON = "released";

const webhookInvalid = () => new ConnectApplyPeerTerminalError({ code: "discord_webhook_invalid" });

const isUnknownWebhook = (error: unknown) =>
  error instanceof DiscordRequestError && isDiscordUnknownWebhook(error);

export const loadPeerWebhook = Effect.fn("connect.discord.loadWebhook")(function* (peerId: string) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const secret = yield* db.connectChatPeerSecret.findUnique({
    where: { peerId },
    select: { webhookId: true, webhookTokenEnvelope: true },
  });
  const { webhookId, webhookTokenEnvelope } = yield* Option.match(Option.fromNullable(secret), {
    onNone: () =>
      Effect.fail(new ConnectApplyPeerTerminalError({ code: "discord_webhook_missing" })),
    onSome: Effect.succeed,
  });
  const token = yield* encryption
    .decryptDiscordConnectWebhookToken({ peerId, envelope: webhookTokenEnvelope })
    .pipe(
      Effect.catchTags({
        AgentEnvironmentDecryptionError: webhookInvalid,
        AgentEnvironmentAuthenticationError: webhookInvalid,
      }),
    );

  return { id: webhookId, token } satisfies DiscordWebhook;
});

const recreateWebhook = Effect.fn("connect.discord.recreateWebhook")(function* (
  context: DiscordDeliveryContext,
) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;
  const encryption = yield* AgentEnvironmentEncryption;

  const peerId = context.targetPeer.id;
  const webhook = yield* discord.createWebhook({
    channelId: context.channelId,
    name: DISCORD_CONNECT_WEBHOOK_NAME,
  });
  const webhookTokenEnvelope = yield* encryption
    .encryptDiscordConnectWebhookToken({ peerId, token: webhook.token })
    .pipe(Effect.catchTag("AgentEnvironmentEncryptionError", webhookInvalid));
  const rotatedAt = new Date(yield* Clock.currentTimeMillis);
  const sealed = { webhookId: webhook.id, webhookTokenEnvelope, rotatedAt };

  yield* db.connectChatPeerSecret.upsert({
    where: { peerId },
    create: { peerId, ...sealed },
    update: sealed,
    select: { peerId: true },
  });
  yield* Effect.logWarning("Re-created the Discord Connect webhook", { peerId });

  return webhook;
});

export const withPeerWebhook = <A, E, R>(
  context: DiscordDeliveryContext,
  use: (webhook: DiscordWebhook) => Effect.Effect<A, E, R>,
) =>
  loadPeerWebhook(context.targetPeer.id).pipe(
    Effect.flatMap((webhook) =>
      use(webhook).pipe(
        Effect.catchIf(isUnknownWebhook, () => Effect.flatMap(recreateWebhook(context), use)),
      ),
    ),
  );

export const peerWebhookId = Effect.fn("connect.discord.webhookId")(function* (peerId: string) {
  const db = yield* PrismaService;

  const secret = yield* db.connectChatPeerSecret.findUnique({
    where: { peerId },
    select: { webhookId: true },
  });

  return Option.map(Option.fromNullable(secret), ({ webhookId }) => webhookId);
});

interface ReleaseInstallationOptions {
  readonly peerId: string;
  readonly installation: { readonly id: string; readonly externalWorkspaceId: string };
}

const releaseInstallation = Effect.fn("connect.discord.releaseInstallation")(function* ({
  peerId,
  installation,
}: ReleaseInstallationOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const others = yield* db.teamConnectionPeer.findMany({
    where: {
      id: { not: peerId },
      status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
      chatInstallation: {
        provider: "discord",
        externalWorkspaceId: installation.externalWorkspaceId,
      },
    },
    select: { chatInstallationId: true },
  });
  const sharesInstallation = Array.some(
    others,
    ({ chatInstallationId }) => chatInstallationId === installation.id,
  );

  if (sharesInstallation) return;

  yield* discord.leaveGuild(installation.externalWorkspaceId).pipe(
    ignoreDiscordFailure("Could not leave the Discord server", { peerId }),
    Effect.when(() => Array.isEmptyArray(others)),
  );
  yield* revokeChatInstallation({ installationId: installation.id, reason: RELEASED_REASON });
});

export interface FinalizeDiscordPeerResourcesOptions {
  readonly peerId: string;
}

export const finalizeDiscordPeerResources = Effect.fn("connect.discord.finalizeResources")(
  function* ({ peerId }: FinalizeDiscordPeerResourcesOptions) {
    const db = yield* PrismaService;
    const discord = yield* DiscordConnect;

    const peer = yield* db.teamConnectionPeer
      .findFirst({
        where: { id: peerId, kind: "discord" },
        select: {
          chatInstallation: { select: { id: true, externalWorkspaceId: true } },
          chatSecret: { select: { webhookId: true } },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(peer)) return;

    const { chatInstallation, chatSecret } = peer.value;
    const now = new Date(yield* Clock.currentTimeMillis);

    yield* retireOpenDiscordCallCards({ discordPeerId: peerId });
    yield* Effect.transposeMapOption(Option.fromNullable(chatSecret), ({ webhookId }) =>
      discord
        .deleteWebhook({ webhookId })
        .pipe(ignoreDiscordFailure("Could not delete the Discord Connect webhook", { peerId })),
    );
    yield* db.connectChatPeerSecret.deleteMany({ where: { peerId } });
    yield* freezeRoster({ peerId, at: now });
    yield* Effect.transposeMapOption(Option.fromNullable(chatInstallation), (installation) =>
      releaseInstallation({ peerId, installation }),
    );
  },
  (effect, options) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Could not release the Discord peer's resources",
        context: { ...options },
      }),
    ),
);

export interface WebhookMessageOptions {
  readonly peerId: string;
  readonly replicaId: string;
  readonly messageId: string;
}

export const isFromReplacedWebhook = Effect.fn("connect.discord.isFromReplacedWebhook")(function* ({
  peerId,
  replicaId,
  messageId,
}: WebhookMessageOptions) {
  const webhookId = yield* peerWebhookId(peerId);

  const replaced = Option.exists(webhookId, (current) => BigInt(messageId) < BigInt(current));

  yield* Effect.logWarning("A Discord message from a replaced webhook can no longer change", {
    peerId,
    replicaId,
  }).pipe(Effect.when(() => replaced));

  return replaced;
});
