import type { DiscordRequestError } from "@reintersect/effect/errors";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { ConnectDiscordChannelUnavailableError } from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, DiscordConnect } from "@reintersect/effect/services";
import { CONNECT_ROSTER_SYNC_JOB_OPTIONS } from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option } from "effect";
import { assertNoLiveChatPeer, planChatPeer } from "#connect/chat/activation";
import { captureChatInstalled } from "#connect/chat/analytics";
import { chatInstallHandoffStore } from "#connect/chat/installSession";
import { retireReplacedChatPeer } from "#connect/chat/lifecycle";
import { alignConnectedCircleKind } from "#connect/circleKind";
import { consumeInvite, loadUsableInvite } from "#connect/invite";
import { readOnlyUrl } from "#connect/link";
import { dropOneTime } from "#connect/oneTimeStore";
import { DbError } from "#errors/index";
import { activateDiscordPeer } from "./activation";
import { loadDiscordInstallSession } from "./channels";
import { resolveDiscordChoice } from "./choice";
import { ignoreDiscordFailure, postDiscordConnectedNotice } from "./notices";

export const DISCORD_CONNECT_WEBHOOK_NAME = "Reintersect Connect";

const WEBHOOK_LIMIT_CODES: ReadonlyArray<number | null> = [30_007, 30_058];

const dbFailure = (message: string) => () => new DbError({ message });

const unavailable = (reason: ConnectDiscordChannelUnavailableError["reason"]) =>
  new ConnectDiscordChannelUnavailableError({ reason });

const webhookFailure = (error: DiscordRequestError) =>
  Match.value(error).pipe(
    Match.when({ code: (code: number | null) => Array.contains(WEBHOOK_LIMIT_CODES, code) }, () =>
      unavailable("webhook_limit"),
    ),
    Match.when({ reason: "forbidden" }, () => unavailable("missing_permissions")),
    Match.orElse((other) => other),
  );

const createWebhook = Effect.fn("connect.discord.createWebhook")(function* (channelId: string) {
  const discord = yield* DiscordConnect;

  return yield* discord
    .createWebhook({ channelId, name: DISCORD_CONNECT_WEBHOOK_NAME })
    .pipe(Effect.catchTag("DiscordRequestError", (error) => Effect.fail(webhookFailure(error))));
});

export interface ChooseDiscordChannelOptions {
  readonly nonce: string;
  readonly channelId: string;
  readonly defaultTagId: Option.Option<string>;
}

export const chooseDiscordChannel = Effect.fn("connect.discord.chooseChannel")(function* ({
  nonce,
  channelId,
  defaultTagId,
}: ChooseDiscordChannelOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;
  const encryption = yield* AgentEnvironmentEncryption;
  const schedule = yield* BackgroundJobs;

  const { handoff, installation } = yield* loadDiscordInstallSession(nonce);
  const { connection, hostPeer, hostTeam } = yield* loadUsableInvite(handoff.inviteToken);

  yield* assertNoLiveChatPeer(connection.id);

  const secret = yield* db.teamConnectionSecret
    .findUniqueOrThrow({ where: { connectionId: connection.id }, select: { linkNonce: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the read-only link")));
  const channel = yield* resolveDiscordChoice({
    installation,
    installerUserId: handoff.installerUserId,
    channelId,
    defaultTagId,
  });
  const plan = yield* planChatPeer({
    connectionId: connection.id,
    provider: "discord",
    externalWorkspaceId: installation.externalWorkspaceId,
    channelId: channel.id,
  });
  const webhook = yield* createWebhook(channel.id);
  const now = new Date(yield* Clock.currentTimeMillis);

  const { peerId, resumed, replaced, kindChange } = yield* encryption
    .encryptDiscordConnectWebhookToken({ peerId: plan.peerId, token: webhook.token })
    .pipe(
      Effect.flatMap((tokenEnvelope) =>
        db.$transaction(
          Effect.gen(function* () {
            yield* assertNoLiveChatPeer(connection.id);

            const peer = yield* activateDiscordPeer({
              connectionId: connection.id,
              plan,
              installation,
              channel,
              webhook: { id: webhook.id, tokenEnvelope },
              now,
            });

            yield* consumeInvite({ token: handoff.inviteToken, peerId: peer.peerId });

            yield* db.connectChatInstallation
              .update({ where: { id: installation.id }, data: { status: "active" } })
              .pipe(Effect.mapError(dbFailure("Failed to activate the Discord installation")));
            yield* db.teamConnection
              .updateMany({
                where: { id: connection.id, status: "pending" },
                data: { status: "active" },
              })
              .pipe(Effect.mapError(dbFailure("Failed to activate the connection")));

            return { ...peer, kindChange: yield* alignConnectedCircleKind(hostTeam.id) };
          }),
        ),
      ),
      Effect.onError(() =>
        discord
          .deleteWebhook({ webhookId: webhook.id })
          .pipe(ignoreDiscordFailure("Could not delete an unused Discord Connect webhook")),
      ),
    );

  yield* Effect.transposeMapOption(
    Option.filter(plan.staleWebhookId, (stale) => stale !== webhook.id),
    (stale) =>
      discord
        .deleteWebhook({ webhookId: stale })
        .pipe(ignoreDiscordFailure("Could not delete the previous Discord Connect webhook")),
  );
  yield* Effect.forEach(replaced, retireReplacedChatPeer, { discard: true });
  yield* schedule("connect-adopt-imported-actors", {
    payload: { peerId, provider: "discord", sourceWorkspaceId: installation.externalWorkspaceId },
    idempotencyKey: peerId,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule adopting imported Discord actors",
      context: { peerId },
    }),
  );
  yield* schedule("connect-chat-roster-sync", {
    payload: { peerId },
    ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the Discord roster sync",
      context: { peerId },
    }),
  );

  const link = readOnlyUrl({ id: connection.id, secret });

  yield* postDiscordConnectedNotice({
    channel: {
      peerId,
      guildId: installation.externalWorkspaceId,
      channelId: channel.id,
      kind: channel.kind,
    },
    names: {
      workspaceName: hostPeer.organization?.name ?? hostPeer.displayName,
      circleName: hostTeam.name,
    },
    readOnlyUrl: link,
    appliedTags: Option.toArray(channel.defaultTagId),
  }).pipe(
    Effect.flatMap((noticeId) =>
      db.teamConnectionPeer
        .update({
          where: { id: peerId },
          data: { chatCursorMessageId: noticeId },
          select: { id: true },
        })
        .pipe(Effect.mapError(dbFailure("Failed to store the Discord cursor"))),
    ),
    ignoreDiscordFailure("Could not post the Discord channel notice"),
  );

  yield* captureChatInstalled({
    connection,
    teamId: hostTeam.id,
    provider: "discord",
    channel,
    resumed,
    replaced,
    kindChange,
  });

  yield* dropOneTime({ store: chatInstallHandoffStore("discord"), id: nonce }).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Could not drop the Discord install handoff", error),
    ),
  );

  return { readOnlyUrl: link, channelName: channel.name };
});
