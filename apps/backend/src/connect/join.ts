import type { TeamVisibility } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/paid/definition";
import type { ExternalCircleOrigin } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { ConnectAlreadyConnectedError } from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { wakeConnectDrain } from "@reintersect/effect/services/connect";
import { Clock, Effect, Option } from "effect";
import { alignConnectedCircleKind, captureCircleKindChange } from "#connect/circleKind";
import { DbError } from "#errors/index";
import { runDeferredAfterCommit, runZeroInPrismaTransaction } from "#zero/effect/prismaTransaction";
import { insertBackfillDeliveries } from "./backfill";
import { createExternalCircle } from "./circles";
import { conversionTransitionFor } from "./conversionSource";
import { consumeInvite, loadUsableInvite } from "./invite";
import { loadWorkspaceIdentity } from "./workspace";

const JOIN_TRANSACTION_TIMEOUT_MS = 30_000;

const dbFailure = (message: string) => () => new DbError({ message });

interface AssertWorkspaceNotConnectedOptions {
  readonly connectionId: string;
  readonly organizationId: string;
}

const assertWorkspaceNotConnected = Effect.fn("connect.assertWorkspaceNotConnected")(function* ({
  connectionId,
  organizationId,
}: AssertWorkspaceNotConnectedOptions) {
  const db = yield* PrismaService;

  const existing = yield* db.teamConnectionPeer
    .findFirst({
      where: { connectionId, organizationId, status: { in: [...CONNECT_LIVE_PEER_STATUSES] } },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection peers")));

  if (existing !== null) return yield* new ConnectAlreadyConnectedError();
});

export interface JoinAsReintersectPeerOptions {
  readonly token: string;
  readonly paid: Paid;
  readonly circleName?: string;
  readonly circleEmoji?: string;
  readonly visibility?: TeamVisibility;
  readonly origin?: ExternalCircleOrigin;
  readonly via?: "invite" | "conversion" | "home";
}

export const joinAsReintersectPeer = Effect.fn("connect.joinAsReintersectPeer")(function* ({
  token,
  paid,
  circleName,
  circleEmoji,
  visibility = "private",
  origin = "member",
  via = "invite",
}: JoinAsReintersectPeerOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { invite, connection, hostPeer, hostTeam } = yield* loadUsableInvite(token);

  if (hostPeer.organizationId === paid.org.id) return yield* new ConnectAlreadyConnectedError();

  yield* assertWorkspaceNotConnected({ connectionId: connection.id, organizationId: paid.org.id });

  const workspace = yield* loadWorkspaceIdentity(paid.org.id);
  const now = yield* Clock.currentTimeMillis;
  const teamId = createId();
  const peerId = createId();
  const transition = yield* conversionTransitionFor({
    connectionId: connection.id,
    conversionSourcePeerId: invite.conversionSourcePeerId,
    now,
  });

  const {
    value: slug,
    deferred,
    joinedKind,
    hostKind,
  } = yield* db.$transaction(
    Effect.gen(function* () {
      const created = yield* runZeroInPrismaTransaction(
        createExternalCircle({
          paid,
          teamId,
          name: circleName ?? hostTeam.name,
          emoji: circleEmoji ?? hostTeam.emoji,
          visibility,
          origin,
          createdAt: now,
        }),
      );

      yield* db.teamConnectionPeer
        .create({
          data: {
            id: peerId,
            connectionId: connection.id,
            kind: "reintersect",
            role: "peer",
            status: "active",
            teamId,
            organizationId: paid.org.id,
            displayName: workspace.name,
            avatarUrl: workspace.logoUrl,
            backfill: hostPeer.backfill,
            joinedAt: new Date(now),
            ...Option.getOrElse(transition, () => ({})),
          },
        })
        .pipe(Effect.mapError(dbFailure("Failed to add the connection peer")));

      yield* consumeInvite({ token, peerId });

      yield* db.teamConnection
        .updateMany({ where: { id: connection.id, status: "pending" }, data: { status: "active" } })
        .pipe(Effect.mapError(dbFailure("Failed to activate the connection")));

      yield* insertBackfillDeliveries({
        connectionId: connection.id,
        sourcePeerId: hostPeer.id,
        targetPeerId: peerId,
        teamId: hostTeam.id,
        backfill: hostPeer.backfill,
        now,
      });

      return {
        ...created,
        joinedKind: yield* alignConnectedCircleKind(teamId),
        hostKind: yield* alignConnectedCircleKind(hostTeam.id),
      };
    }),
    { timeout: JOIN_TRANSACTION_TIMEOUT_MS },
  );

  yield* runDeferredAfterCommit(deferred);
  yield* Effect.forkDaemon(wakeConnectDrain);

  const session = analytics.sessionFromAuth(paid, { circleId: teamId });

  yield* session.capture("circle_connection_peer_joined", {
    target_connection_id: connection.id,
    peer_kind: "reintersect",
    via,
  });
  yield* captureCircleKindChange({ session, change: joinedKind });
  yield* Effect.transposeMapOption(Option.fromNullable(connection.createdByMember), (member) =>
    captureCircleKindChange({
      session: analytics.forSubject({
        memberId: member.id,
        userId: member.userId,
        orgId: member.organizationId,
        circleId: hostTeam.id,
      }),
      change: hostKind,
    }),
  );

  return { teamId, slug, peerId, connectionId: connection.id };
});
