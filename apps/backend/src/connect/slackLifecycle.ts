import type { Prisma } from "@reintersect/database";
import type { ConnectActingSide } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { retireOpenCallCards } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectSlackChannelUnavailableError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES, CONNECT_PEER_PAUSE } from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { cancelPendingDeliveries } from "./deliveries";
import { slackDisconnectedNotice } from "./slackCopy";
import { ignoreNoticeFailure, postChannelNotice } from "./slackNotices";
import { openSlackBotToken } from "./slackToken";

const UNPAUSED_LIVE_PEER = {
  in: [...CONNECT_LIVE_PEER_STATUSES],
  not: "paused",
} satisfies Prisma.EnumConnectPeerStatusFilter;

const dbFailure = (message: string) => () => new DbError({ message });

export const assertNoActiveSlackPeer = Effect.fn("connect.slack.assertNoActiveSlackPeer")(
  function* (connectionId: string) {
    const db = yield* PrismaService;

    const existing = yield* db.teamConnectionPeer
      .findFirst({
        where: { connectionId, kind: "slack", status: UNPAUSED_LIVE_PEER },
        select: { id: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the connection peers")));

    if (existing !== null) return yield* new ConnectAlreadyConnectedError();
  },
);

export interface RevokeInstallationOptions {
  readonly installationId: string;
  readonly reason: string;
}

export const revokeInstallation = Effect.fn("connect.slack.revokeInstallation")(function* ({
  installationId,
  reason,
}: RevokeInstallationOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const revokedAt = new Date(now);
  const pausedUntil = new Date(now + Duration.toMillis(CONNECT_PEER_PAUSE));

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const installation = yield* db.slackInstallation.updateMany({
          where: { id: installationId, status: { not: "revoked" } },
          data: { status: "revoked", revokedAt },
        });
        const peers = yield* db.teamConnectionPeer.updateMany({
          where: { slackInstallationId: installationId, status: UNPAUSED_LIVE_PEER },
          data: { status: "paused", statusReason: reason, pausedUntil },
        });

        yield* db.slackInstallationSecret.deleteMany({ where: { installationId } });

        return { revoked: installation.count > 0, pausedPeers: peers.count };
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to revoke the Slack installation")));
});

export interface ActivateSlackPeerOptions {
  readonly connectionId: string;
  readonly installation: {
    readonly id: string;
    readonly slackTeamId: string;
    readonly appId: string;
    readonly slackTeamName: string;
    readonly slackTeamIconUrl: string | null;
  };
  readonly channel: { readonly id: string; readonly name: string };
  readonly now: Date;
}

interface RetireSlackPeerOptions {
  readonly peerId: string;
  readonly now: Date;
}

const retireSlackPeer = Effect.fn("connect.slack.retirePeer")(function* ({
  peerId,
  now,
}: RetireSlackPeerOptions) {
  const db = yield* PrismaService;

  const { count } = yield* db.teamConnectionPeer
    .updateMany({
      where: { id: peerId, status: "paused" },
      data: { status: "revoked", statusReason: "replaced", pausedUntil: null, disconnectedAt: now },
    })
    .pipe(Effect.mapError(dbFailure("Failed to retire the paused Slack peer")));

  yield* cancelPendingDeliveries({ peerId, now }).pipe(
    Effect.mapError(dbFailure("Failed to cancel the paused Slack peer's deliveries")),
    Effect.when(() => count > 0),
  );

  return Option.liftPredicate(peerId, () => count > 0);
});

export const activateSlackPeer = Effect.fn("connect.slack.activatePeer")(function* ({
  connectionId,
  installation,
  channel,
  now,
}: ActivateSlackPeerOptions) {
  const db = yield* PrismaService;

  const paused = yield* db.teamConnectionPeer
    .findFirst({
      where: { connectionId, kind: "slack", status: "paused" },
      select: {
        id: true,
        slackChannelId: true,
        slackInstallation: { select: { slackTeamId: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the paused Slack peer")));

  const slackFields = {
    displayName: installation.slackTeamName,
    avatarUrl: installation.slackTeamIconUrl,
    slackInstallationId: installation.id,
    slackChannelName: channel.name,
  };
  const resumable = Option.filter(
    Option.fromNullable(paused),
    (peer) =>
      peer.slackChannelId === channel.id &&
      peer.slackInstallation?.slackTeamId === installation.slackTeamId,
  );

  if (Option.isSome(resumable)) {
    const { count } = yield* db.teamConnectionPeer
      .updateMany({
        where: { id: resumable.value.id, status: "paused" },
        data: { status: "active", statusReason: null, pausedUntil: null, ...slackFields },
      })
      .pipe(Effect.mapError(dbFailure("Failed to resume the Slack peer")));

    if (count === 0) return yield* new ConnectAlreadyConnectedError();

    return { peerId: resumable.value.id, resumed: true, replacedPeerId: Option.none<string>() };
  }

  const replacedPeerId = yield* Effect.transposeMapOption(Option.fromNullable(paused), ({ id }) =>
    retireSlackPeer({ peerId: id, now }),
  ).pipe(Effect.map(Option.flatten));
  const holder = yield* db.teamConnectionPeer
    .findFirst({
      where: {
        slackInstallation: { slackTeamId: installation.slackTeamId, appId: installation.appId },
        slackChannelId: channel.id,
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to check the Slack channel")));

  if (holder !== null) {
    return yield* new ConnectSlackChannelUnavailableError({ reason: "connected_elsewhere" });
  }

  const peerId = createId();
  const created = yield* db.teamConnectionPeer
    .create({
      data: {
        id: peerId,
        connectionId,
        kind: "slack",
        role: "peer",
        status: "active",
        slackChannelId: channel.id,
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

  return { peerId, resumed: false, replacedPeerId };
});

const loadDisconnectedSlackPeer = Effect.fn("connect.slack.loadDisconnectedPeer")(function* (
  peerId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findUnique({
      where: { id: peerId },
      include: {
        slackInstallation: { include: { secret: true } },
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
        installation: Option.fromNullable(slackPeer.slackInstallation),
        secret: Option.fromNullable(slackPeer.slackInstallation?.secret),
        channelId: Option.fromNullable(slackPeer.slackChannelId),
        hostPeer: Array.head(slackPeer.connection.peers),
      }).pipe(Option.map((found) => ({ ...found, peerId: slackPeer.id }))),
    ),
  );
});

type DisconnectedSlackPeer = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadDisconnectedSlackPeer>>
>;

const retireSlackChannel = Effect.fn("connect.slack.retireChannel")(function* ({
  peerId,
  installation,
  secret,
  channelId,
  hostPeer,
}: DisconnectedSlackPeer) {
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

export const retireReplacedSlackPeer = Effect.fn("connect.slack.retireReplacedPeer")(
  function* (peerId: string) {
    const loaded = yield* loadDisconnectedSlackPeer(peerId);

    yield* Effect.transposeMapOption(loaded, retireSlackChannel);
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logError("Could not retire the replaced Slack channel", error),
  ),
);

export interface FinalizeSlackPeerDisconnectOptions {
  readonly peerId: string;
  readonly by: ConnectActingSide;
}

export const finalizeSlackPeerDisconnect = Effect.fn("connect.slack.finalizeDisconnect")(
  function* ({ peerId, by }: FinalizeSlackPeerDisconnectOptions) {
    const db = yield* PrismaService;
    const slack = yield* Slack;

    const loaded = yield* loadDisconnectedSlackPeer(peerId);

    if (Option.isNone(loaded)) return;

    const { installation } = loaded.value;
    const token = yield* retireSlackChannel(loaded.value);
    const logSlackFailure = (error: { readonly _tag: string }) =>
      Effect.logWarning("Could not reach Slack while disconnecting", { causeTag: error._tag });

    const others = yield* db.teamConnectionPeer
      .findMany({
        where: {
          id: { not: peerId },
          status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
          slackInstallation: { slackTeamId: installation.slackTeamId, appId: installation.appId },
        },
        select: { slackInstallationId: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the Slack peers")));

    const sharesInstallation = Array.some(
      others,
      ({ slackInstallationId }) => slackInstallationId === installation.id,
    );

    if (sharesInstallation) return;

    yield* Effect.transposeMapOption(token, (opened) =>
      slack.revokeToken(opened).pipe(Effect.catchTag("SlackApiError", logSlackFailure)),
    ).pipe(Effect.when(() => Array.isEmptyArray(others)));
    yield* revokeInstallation({ installationId: installation.id, reason: `disconnected_by_${by}` });
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logError("Could not finish the Slack disconnect", error),
  ),
);
