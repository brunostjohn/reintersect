import type { Paid } from "#middleware/paid/definition";
import type { HomeCircle, HomeConnectionSkip } from "./types";
import { PrismaService } from "@reintersect/database";
import { homeWorkspace } from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { createHomeCircle, removeHomeCircle } from "./homeCircle";
import { joinAsReintersectPeer } from "./join";
import { workspaceMemberPaid } from "./paid";
import { createHostConnection } from "./peers";
import { findProspectCircle } from "./prospectCircle";

const PEER_CIRCLE_NAME = "Reintersect";

const PEER_CIRCLE_EMOJI = "💜";

const skipHomeConnection = (organizationId: string, reason: HomeConnectionSkip) =>
  Effect.logInfo("Skipped the home connection", { organizationId, reason }).pipe(
    Effect.as(Option.none()),
  );

interface IsConnectedToHomeOptions {
  readonly organizationId: string;
  readonly homeOrganizationId: string;
}

const isConnectedToHome = Effect.fn("connect.isConnectedToHome")(function* ({
  organizationId,
  homeOrganizationId,
}: IsConnectedToHomeOptions) {
  const db = yield* PrismaService;

  const peers = yield* db.teamConnectionPeer
    .count({
      where: {
        organizationId,
        connection: { peers: { some: { role: "host", organizationId: homeOrganizationId } } },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the home connection" })));

  return peers > 0;
});

const releasePendingHost = Effect.fn("connect.releasePendingHomeHost")(
  function* (connectionId: string) {
    const db = yield* PrismaService;

    const disconnectedAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.teamConnectionPeer.updateMany({
      where: { connectionId, role: "host", connection: { status: "pending" } },
      data: {
        teamId: null,
        status: "disconnected",
        statusReason: "home_join_failed",
        disconnectedAt,
      },
    });
  },
  (effect, connectionId) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to release the host of a failed home connection",
        context: { connectionId },
      }),
    ),
);

interface ConnectThroughHomeCircleOptions {
  readonly homePaid: Paid;
  readonly ownerPaid: Paid;
  readonly circle: HomeCircle;
}

const connectThroughHomeCircle = Effect.fn("connect.connectThroughHomeCircle")(function* ({
  homePaid,
  ownerPaid,
  circle,
}: ConnectThroughHomeCircleOptions) {
  const host = yield* createHostConnection({
    paid: homePaid,
    teamId: circle.id,
    backfill: circle.backfill,
    via: "home",
  });
  const joined = yield* joinAsReintersectPeer({
    token: host.invite.token,
    paid: ownerPaid,
    circleName: PEER_CIRCLE_NAME,
    circleEmoji: PEER_CIRCLE_EMOJI,
    visibility: "public",
    origin: "system",
    via: "home",
  }).pipe(Effect.onError(() => releasePendingHost(host.connection.id)));

  return { connectionId: host.connection.id, homeTeamId: circle.id, teamId: joined.teamId };
});

interface ConnectThroughNewCircleOptions {
  readonly homePaid: Paid;
  readonly ownerPaid: Paid;
}

const connectThroughNewCircle = Effect.fn("connect.connectThroughNewCircle")(function* ({
  homePaid,
  ownerPaid,
}: ConnectThroughNewCircleOptions) {
  const circle = yield* createHomeCircle({ paid: homePaid, name: ownerPaid.org.name });

  return yield* connectThroughHomeCircle({ homePaid, ownerPaid, circle }).pipe(
    Effect.onError(() => removeHomeCircle({ paid: homePaid, circle })),
  );
});

export interface ConnectHomeWorkspaceOptions {
  readonly organizationId: string;
  readonly ownerUserId: string;
}

export const connectHomeWorkspace = Effect.fn("connect.connectHomeWorkspace")(function* ({
  organizationId,
  ownerUserId,
}: ConnectHomeWorkspaceOptions) {
  const home = yield* homeWorkspace;

  if (Option.isNone(home)) return yield* skipHomeConnection(organizationId, "not_configured");

  const homeOrganizationId = home.value.organizationId;
  const homePaid = yield* workspaceMemberPaid({
    organizationId: homeOrganizationId,
    member: { id: home.value.memberId },
  });
  const ownerPaid = yield* workspaceMemberPaid({
    organizationId,
    member: { userId: ownerUserId },
  });

  if (Option.isNone(homePaid)) return yield* skipHomeConnection(organizationId, "home_missing");
  if (Option.isNone(ownerPaid)) return yield* skipHomeConnection(organizationId, "owner_missing");
  if (yield* isConnectedToHome({ organizationId, homeOrganizationId })) {
    return yield* skipHomeConnection(organizationId, "already_connected");
  }

  const prospect = yield* findProspectCircle({
    homeOrganizationId,
    email: ownerPaid.value.user.email,
  });
  const sides = { homePaid: homePaid.value, ownerPaid: ownerPaid.value };

  return yield* Option.match(prospect, {
    onNone: () => connectThroughNewCircle(sides),
    onSome: (circle) =>
      connectThroughHomeCircle({ ...sides, circle }).pipe(
        Effect.catchTag("ConnectAlreadyConnectedError", () => connectThroughNewCircle(sides)),
      ),
  }).pipe(Effect.asSome);
});
