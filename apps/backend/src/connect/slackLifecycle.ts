import type { RetiredChatChannel } from "#connect/chat/types";
import { retireOpenCallCards } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectSlackChannelUnavailableError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { planChatPeer, retireReplacedChatPeers } from "#connect/chat/activation";
import { DbError } from "#errors/index";
import { slackDisconnectedNotice } from "./slackCopy";
import { ignoreNoticeFailure, postChannelNotice } from "./slackNotices";
import { openSlackBotToken } from "./slackToken";

const dbFailure = (message: string) => () => new DbError({ message });

export interface ActivateSlackPeerOptions {
  readonly connectionId: string;
  readonly installation: {
    readonly id: string;
    readonly externalWorkspaceId: string;
    readonly appId: string;
    readonly externalWorkspaceName: string;
    readonly externalWorkspaceIconUrl: string | null;
  };
  readonly channel: { readonly id: string; readonly name: string };
  readonly now: Date;
}

export const activateSlackPeer = Effect.fn("connect.slack.activatePeer")(function* ({
  connectionId,
  installation,
  channel,
  now,
}: ActivateSlackPeerOptions) {
  const db = yield* PrismaService;

  const plan = yield* planChatPeer({
    connectionId,
    provider: "slack",
    externalWorkspaceId: installation.externalWorkspaceId,
    channelId: channel.id,
  });
  const replaced = yield* retireReplacedChatPeers({ replaced: plan.replaced, now });
  const slackFields = {
    displayName: installation.externalWorkspaceName,
    avatarUrl: installation.externalWorkspaceIconUrl,
    chatInstallationId: installation.id,
    chatChannelName: channel.name,
    chatChannelKind: "text",
  } as const;

  if (plan.resume) {
    const { count } = yield* db.teamConnectionPeer
      .updateMany({
        where: { id: plan.peerId, status: "paused" },
        data: { status: "active", statusReason: null, pausedUntil: null, ...slackFields },
      })
      .pipe(Effect.mapError(dbFailure("Failed to resume the Slack peer")));

    if (count === 0) return yield* new ConnectAlreadyConnectedError();

    return { peerId: plan.peerId, resumed: true, replaced };
  }

  const holder = yield* db.teamConnectionPeer
    .findFirst({
      where: {
        chatInstallation: {
          provider: "slack",
          externalWorkspaceId: installation.externalWorkspaceId,
          appId: installation.appId,
        },
        chatChannelId: channel.id,
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to check the Slack channel")));

  if (holder !== null) {
    return yield* new ConnectSlackChannelUnavailableError({ reason: "connected_elsewhere" });
  }

  const created = yield* db.teamConnectionPeer
    .create({
      data: {
        id: plan.peerId,
        connectionId,
        kind: "slack",
        role: "peer",
        status: "active",
        chatChannelId: channel.id,
        backfill: "none",
        joinedAt: now,
        ...slackFields,
      },
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(false)),
      Effect.mapError(dbFailure("Failed to add the Slack peer")),
    );

  if (!created) return yield* new ConnectAlreadyConnectedError();

  return { peerId: plan.peerId, resumed: false, replaced };
});

const loadRetiringSlackPeer = Effect.fn("connect.slack.loadRetiringPeer")(function* (
  peerId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findUnique({
      where: { id: peerId },
      include: {
        chatInstallation: { include: { secret: true } },
        connection: {
          include: {
            peers: { where: { role: "host" }, include: { team: true, organization: true } },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack peer")));

  return Option.fromNullable(peer).pipe(
    Option.filter(({ kind }) => kind === "slack"),
    Option.flatMap((slackPeer) =>
      Option.all({
        installation: Option.fromNullable(slackPeer.chatInstallation),
        secret: Option.fromNullable(slackPeer.chatInstallation?.secret),
        channelId: Option.fromNullable(slackPeer.chatChannelId),
        hostPeer: Array.head(slackPeer.connection.peers),
      }).pipe(Option.map((found) => ({ ...found, peerId: slackPeer.id }))),
    ),
  );
});

type RetiringSlackPeer = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadRetiringSlackPeer>>
>;

const retireSlackChannel = Effect.fn("connect.slack.retireChannel")(function* ({
  peerId,
  installation,
  secret,
  channelId,
  hostPeer,
}: RetiringSlackPeer) {
  const token = yield* openSlackBotToken({
    installationId: installation.id,
    envelope: Option.some(secret.tokenEnvelope),
  });

  yield* Option.match(token, {
    onNone: () =>
      Effect.logError("Could not open the Slack bot token to retire a channel", { peerId }),
    onSome: (opened) =>
      postChannelNotice({
        token: opened,
        peerId,
        channelId,
        installation,
        text: slackDisconnectedNotice({
          circleName: hostPeer.team?.name ?? hostPeer.displayName,
          workspaceName: hostPeer.organization?.name ?? hostPeer.displayName,
        }),
      }).pipe(ignoreNoticeFailure("Could not post the final Slack notice")),
  });
  yield* retireOpenCallCards({ slackPeerId: peerId });

  return token;
});

export const retireSlackPeerChannel = Effect.fn("connect.slack.retirePeerChannel")(function* (
  peerId: string,
) {
  const slack = yield* Slack;

  const loaded = yield* loadRetiringSlackPeer(peerId);

  return yield* Effect.transposeMapOption(loaded, (peer) =>
    retireSlackChannel(peer).pipe(
      Effect.map(
        (token) =>
          ({
            installation: peer.installation,
            release: Effect.transposeMapOption(token, (opened) =>
              slack.revokeToken(opened).pipe(
                Effect.catchTag("SlackApiError", (error) =>
                  Effect.logWarning("Could not reach Slack while disconnecting", {
                    causeTag: error._tag,
                  }),
                ),
              ),
            ).pipe(Effect.asVoid),
          }) satisfies RetiredChatChannel,
      ),
    ),
  );
});
