import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ConnectSlackChannelUnavailableError,
  ConnectSlackInstallationRevokedError,
  SlackOAuthHandoffInvalidError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption, AnalyticsService, Slack } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Chunk, Clock, Effect, Option, Order, pipe, Stream } from "effect";
import { DbError } from "#errors/index";
import { consumeInvite, loadUsableInvite } from "./invite";
import { readOnlyUrl } from "./link";
import { slackConnectedNotice } from "./slackCopy";
import { dropSlackInstallHandoff, readSlackInstallHandoff } from "./slackInstallSession";
import {
  activateSlackPeer,
  assertNoActiveSlackPeer,
  retireReplacedSlackPeer,
} from "./slackLifecycle";
import { ignoreNoticeFailure, postChannelNotice } from "./slackNotices";

const dbFailure = (message: string) => () => new DbError({ message });

const unavailable = (reason: ConnectSlackChannelUnavailableError["reason"]) =>
  new ConnectSlackChannelUnavailableError({ reason });

const revoked = () => Effect.fail(new ConnectSlackInstallationRevokedError());

const byName = Order.mapInput(Order.string, ({ name }: SlackConversation) => name);

const loadInstallSession = Effect.fn("connect.slack.loadInstallSession")(function* (nonce: string) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const handoff = yield* readSlackInstallHandoff(nonce).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new SlackOAuthHandoffInvalidError()),
        onSome: Effect.succeed,
      }),
    ),
  );
  const row = yield* db.slackInstallation
    .findUnique({ where: { id: handoff.installationId }, include: { secret: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack installation")));
  const installation = yield* Option.fromNullable(row).pipe(
    Effect.catchTag("NoSuchElementException", () => new SlackOAuthHandoffInvalidError()),
  );
  const secret = yield* Option.fromNullable(installation.secret).pipe(
    Effect.catchTag("NoSuchElementException", revoked),
  );

  if (installation.status === "revoked") return yield* revoked();

  const token = yield* encryption
    .decryptSlackConnectBotToken({
      installationId: installation.id,
      envelope: secret.tokenEnvelope,
    })
    .pipe(Effect.orDie);

  return { handoff, installation, token };
});

export interface ListInstallChannelsOptions {
  readonly nonce: string;
}

export const listInstallChannels = Effect.fn("connect.slack.listInstallChannels")(function* ({
  nonce,
}: ListInstallChannelsOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { handoff, installation, token } = yield* loadInstallSession(nonce);

  const taken = yield* db.teamConnectionPeer
    .findMany({
      where: {
        slackInstallation: { slackTeamId: installation.slackTeamId, appId: installation.appId },
        slackChannelId: { not: null },
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        NOT: { status: "paused", connection: { invites: { some: { id: handoff.inviteToken } } } },
      },
      select: { slackChannelId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connected channels")));
  const conversations = yield* slack
    .listBotConversations(token)
    .pipe(
      Stream.runCollect,
      Effect.map(Chunk.toReadonlyArray),
      Effect.catchTag("SlackTokenInvalidError", revoked),
    );

  const takenIds = Array.filterMap(taken, ({ slackChannelId }) =>
    Option.fromNullable(slackChannelId),
  );
  const channels = pipe(
    conversations,
    Array.filter(
      (channel) =>
        !channel.isArchived &&
        (!channel.isPrivate || channel.isMember) &&
        !Array.contains(takenIds, channel.id),
    ),
    Array.sort(byName),
    Array.map((channel) => ({
      id: channel.id,
      name: channel.name,
      isPrivate: channel.isPrivate,
      isMember: channel.isMember,
      memberCount: Option.getOrUndefined(channel.memberCount),
    })),
  );

  return {
    installation: {
      slackTeamName: installation.slackTeamName,
      slackTeamIconUrl: installation.slackTeamIconUrl,
    },
    channels,
  };
});

interface ResolveChannelOptions {
  readonly token: SlackToken;
  readonly channelId: string;
}

const resolveChannel = Effect.fn("connect.slack.resolveChannel")(function* ({
  token,
  channelId,
}: ResolveChannelOptions) {
  const slack = yield* Slack;

  const channel = yield* slack.conversationInfo({ token, channelId }).pipe(
    Effect.catchTags({
      SlackTokenInvalidError: revoked,
      SlackApiError: (error) =>
        Effect.fail(
          error.cause._tag === "SlackPlatformCause" && error.cause.code === "channel_not_found"
            ? unavailable("not_found")
            : error,
        ),
    }),
  );

  if (channel.isArchived) return yield* unavailable("archived");
  if (channel.isPrivate && !channel.isMember) return yield* unavailable("private_not_joined");

  yield* slack.joinConversation({ token, channelId }).pipe(
    Effect.catchTag("SlackTokenInvalidError", revoked),
    Effect.when(() => !channel.isMember),
  );

  return channel;
});

export interface ChooseChannelOptions {
  readonly nonce: string;
  readonly channelId: string;
}

export const chooseChannel = Effect.fn("connect.slack.chooseChannel")(function* ({
  nonce,
  channelId,
}: ChooseChannelOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;

  const { handoff, installation, token } = yield* loadInstallSession(nonce);
  const { connection, hostPeer, hostTeam } = yield* loadUsableInvite(handoff.inviteToken);

  yield* assertNoActiveSlackPeer(connection.id);

  const secret = yield* db.teamConnectionSecret
    .findUniqueOrThrow({ where: { connectionId: connection.id }, select: { linkNonce: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the read-only link")));
  const channel = yield* resolveChannel({ token, channelId });
  const now = new Date(yield* Clock.currentTimeMillis);

  const { peerId, resumed, replacedPeerId } = yield* db.$transaction(
    Effect.gen(function* () {
      yield* assertNoActiveSlackPeer(connection.id);

      const peer = yield* activateSlackPeer({
        connectionId: connection.id,
        installation,
        channel,
        now,
      });

      yield* consumeInvite({ token: handoff.inviteToken, peerId: peer.peerId });

      yield* db.slackInstallation
        .update({ where: { id: installation.id }, data: { status: "active" } })
        .pipe(Effect.mapError(dbFailure("Failed to activate the Slack installation")));
      yield* db.teamConnection
        .updateMany({ where: { id: connection.id, status: "pending" }, data: { status: "active" } })
        .pipe(Effect.mapError(dbFailure("Failed to activate the connection")));

      return peer;
    }),
  );

  yield* schedule("connect-adopt-imported-actors", {
    payload: { peerId, slackTeamId: installation.slackTeamId },
    idempotencyKey: peerId,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule adopting imported Slack actors",
      context: { peerId },
    }),
  );

  yield* Effect.transposeMapOption(replacedPeerId, retireReplacedSlackPeer);

  const link = readOnlyUrl({ id: connection.id, secret });

  yield* postChannelNotice({
    token,
    peerId,
    channelId: channel.id,
    installation,
    text: slackConnectedNotice({
      circleName: hostTeam.name,
      workspaceName: hostPeer.organization?.name ?? hostPeer.displayName,
      readOnlyUrl: link,
    }),
  }).pipe(ignoreNoticeFailure("Could not post the Slack channel notice"));

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member
        .findUnique({ where: { id }, select: { id: true, userId: true, organizationId: true } })
        .pipe(Effect.mapError(dbFailure("Failed to load the connection creator"))),
  );

  yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) => {
    const session = analytics.forSubject({
      memberId: member.id,
      userId: member.userId,
      orgId: member.organizationId,
      circleId: hostTeam.id,
    });

    return Effect.all([
      session.capture("connect_slack_installed", {
        target_connection_id: connection.id,
        private_channel: channel.isPrivate,
        resumed,
      }),
      session
        .capture("circle_connection_peer_joined", {
          target_connection_id: connection.id,
          peer_kind: "slack",
          via: "invite",
        })
        .pipe(Effect.unless(() => resumed)),
      session
        .capture("circle_connection_disconnected", {
          target_connection_id: connection.id,
          by: "peer",
          peer_kind: "slack",
          reason: "replaced",
        })
        .pipe(Effect.when(() => Option.isSome(replacedPeerId))),
    ]);
  });

  yield* dropSlackInstallHandoff(nonce).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Could not drop the Slack install handoff", error),
    ),
  );

  return { readOnlyUrl: link, channelName: channel.name };
});
