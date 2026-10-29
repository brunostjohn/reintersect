import type { ConnectBackfill } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/paid/definition";
import type { ConnectActingSide } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { retireOriginCallCards } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectPeerNotFoundError,
  ConnectPeerStateError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { freezeRoster, wakeConnectDrain } from "@reintersect/effect/services/connect";
import { mintConnectToken } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option } from "effect";
import { finalizeChatPeerDisconnect } from "#connect/chat/lifecycle";
import { DbError } from "#errors/index";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { assertCircleExternal, assertCircleNotConnected } from "./access";
import { cancelPendingDeliveries } from "./deliveries";
import { createInvite } from "./invite";
import { loadWorkspaceIdentity } from "./workspace";

const dbFailure = (message: string) => () => new DbError({ message });

export interface CreateHostConnectionOptions {
  readonly paid: Paid;
  readonly teamId: string;
  readonly backfill: ConnectBackfill;
  readonly via?: "member" | "home";
}

export const createHostConnection = Effect.fn("connect.createHostConnection")(function* ({
  paid,
  teamId,
  backfill,
  via = "member",
}: CreateHostConnectionOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const stories = yield* StoryScheduler;

  const workspace = yield* loadWorkspaceIdentity(paid.org.id);
  const now = yield* Clock.currentTimeMillis;
  const connectionId = createId();
  const hostPeerId = createId();
  const linkNonce = mintConnectToken();

  const invite = yield* db.$transaction(
    Effect.gen(function* () {
      yield* assertCircleNotConnected(teamId);
      yield* assertCircleExternal(teamId);

      const created = yield* db.teamConnection
        .create({
          data: {
            id: connectionId,
            status: "pending",
            createdByMemberId: paid.member.id,
            hostPeerId,
            secret: { create: { linkNonce } },
            peers: {
              create: {
                id: hostPeerId,
                kind: "reintersect",
                role: "host",
                status: "active",
                teamId,
                organizationId: paid.org.id,
                displayName: workspace.name,
                avatarUrl: workspace.logoUrl,
                backfill,
                joinedAt: new Date(now),
              },
            },
          },
        })
        .pipe(
          Effect.as(true),
          Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(false)),
          Effect.mapError(dbFailure("Failed to create the connection")),
        );

      if (!created) return yield* new ConnectAlreadyConnectedError();

      return yield* createInvite({ connectionId, memberId: paid.member.id });
    }),
  );

  yield* stories.requestRegate({ organizationId: paid.org.id, scope: { _tag: "circle", teamId } });
  yield* analytics
    .sessionFromAuth(paid, { circleId: teamId })
    .capture("circle_connection_created", {
      target_circle_id: teamId,
      target_connection_id: connectionId,
      backfill,
      via,
    });

  return { connection: { id: connectionId, secret: { linkNonce } }, hostPeerId, invite };
});

interface ConnectPeerTarget {
  readonly connectionId: string;
  readonly peerId: string;
}

const loadTargetPeer = Effect.fn("connect.loadTargetPeer")(function* ({
  connectionId,
  peerId,
}: ConnectPeerTarget) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findFirst({
      where: { id: peerId, connectionId },
      select: { id: true, kind: true, role: true, status: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection peer")));

  return yield* Option.fromNullable(peer).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectPeerNotFoundError()),
  );
});

export interface MarkPeerDisconnectedOptions {
  readonly peerId: string;
  readonly by: ConnectActingSide;
}

export const markPeerDisconnected = Effect.fn("connect.markPeerDisconnected")(function* ({
  peerId,
  by,
}: MarkPeerDisconnectedOptions) {
  const db = yield* PrismaService;

  const disconnectedAt = new Date(yield* Clock.currentTimeMillis);

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const { count } = yield* db.teamConnectionPeer.updateMany({
          where: { id: peerId, status: { in: [...CONNECT_LIVE_PEER_STATUSES] } },
          data: { status: "disconnected", statusReason: `disconnected_by_${by}`, disconnectedAt },
        });

        yield* cancelPendingDeliveries({ peerId, now: disconnectedAt }).pipe(
          Effect.when(() => count > 0),
        );
        yield* freezeRoster({ peerId, at: disconnectedAt }).pipe(Effect.when(() => count > 0));

        return count > 0;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to disconnect the peer")));
});

export interface DisconnectPeerOptions extends ConnectPeerTarget {
  readonly by: ConnectActingSide;
  readonly paid: Paid;
}

export const disconnectPeer = Effect.fn("connect.disconnectPeer")(function* ({
  connectionId,
  peerId,
  by,
  paid,
}: DisconnectPeerOptions) {
  const analytics = yield* AnalyticsService;

  const target = yield* loadTargetPeer({ connectionId, peerId });

  if (target.role === "host") return yield* new ConnectPeerStateError({ expected: "peer" });

  const disconnected = yield* markPeerDisconnected({ peerId, by });

  if (!disconnected) return yield* new ConnectPeerStateError({ expected: "active" });

  yield* analytics.sessionFromAuth(paid).capture("circle_connection_disconnected", {
    target_connection_id: connectionId,
    by,
    peer_kind: target.kind,
    reason: "manual",
  });

  yield* Match.value(target.kind).pipe(
    Match.when("reintersect", () => retireOriginCallCards({ connectionId, originPeerId: peerId })),
    Match.orElse((kind) => finalizeChatPeerDisconnect({ peer: { id: peerId, kind }, by })),
  );

  return { peerId };
});

export const retryDeadDeliveries = Effect.fn("connect.retryDeadDeliveries")(function* ({
  connectionId,
  peerId,
}: ConnectPeerTarget) {
  const db = yield* PrismaService;

  yield* loadTargetPeer({ connectionId, peerId });

  const { count } = yield* db.connectDelivery
    .updateMany({
      where: { connectionId, targetPeerId: peerId, state: "dead" },
      data: {
        state: "pending",
        attempts: 0,
        attemptStartedAt: null,
        lastErrorCode: null,
        finishedAt: null,
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to retry the dead deliveries")));

  yield* Effect.when(Effect.forkDaemon(wakeConnectDrain), () => count > 0);

  return { retried: count };
});
