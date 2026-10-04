import type { OwnPeer } from "./types";
import { activeSessionMemberWhere, PrismaService, type TeamRole } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectCircleNotExternalError,
  ConnectConnectionNotFoundError,
  ConnectDisabledError,
  ConnectPeerStateError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { CurrentPaid, type Paid } from "#middleware/paid/definition";
import { connectEnabled } from "./flag";

const CIRCLE_ADMIN_ROLES: TeamRole[] = ["owner", "admin"];

const dbFailure = (message: string) => () => new DbError({ message });

export const requireConnectAccess = Effect.gen(function* () {
  const paid = yield* CurrentPaid;

  const enabled = yield* connectEnabled({ org: paid.org, user: paid.user });

  if (!enabled) return yield* new ConnectDisabledError();

  return paid;
});

interface AssertCircleAdminOptions {
  readonly paid: Paid;
  readonly teamId: string;
}

export const assertCircleAdmin = Effect.fn("connect.assertCircleAdmin")(function* ({
  paid,
  teamId,
}: AssertCircleAdminOptions) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember
    .findFirst({
      where: {
        teamId,
        disabled: false,
        role: { in: CIRCLE_ADMIN_ROLES },
        team: { orgId: paid.org.id },
        member: activeSessionMemberWhere({
          memberId: paid.member.id,
          orgId: paid.org.id,
          userId: paid.user.id,
        }),
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to check circle access")));

  if (membership === null) {
    return yield* new UnauthorizedError({
      message: "Only circle admins and owners can manage its connections",
    });
  }
});

export const assertCircleNotConnected = Effect.fn("connect.assertCircleNotConnected")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findUnique({ where: { teamId }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the circle connection")));

  if (peer !== null) return yield* new ConnectAlreadyConnectedError();
});

export const assertCircleExternal = Effect.fn("connect.assertCircleExternal")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team
    .findFirst({ where: { id: teamId, external: true }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the circle")));

  if (circle === null) return yield* new ConnectCircleNotExternalError();
});

export const loadConnectionForAdmin = Effect.fn("connect.loadConnectionForAdmin")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const paid = yield* requireConnectAccess;

  const rows = yield* db.teamConnectionPeer
    .findMany({
      where: {
        connectionId,
        organizationId: paid.org.id,
        kind: "reintersect",
        teamId: { not: null },
      },
      include: { connection: { include: { secret: true } } },
      orderBy: { createdAt: "desc" },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection")));

  const { connection, ...peer } = yield* Array.findFirst(rows, ({ status }) =>
    Array.contains(CONNECT_LIVE_PEER_STATUSES, status),
  ).pipe(
    Option.orElse(() => Array.head(rows)),
    Effect.catchTag("NoSuchElementException", () => new ConnectConnectionNotFoundError()),
  );
  const teamId = yield* Option.fromNullable(peer.teamId).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectConnectionNotFoundError()),
  );
  const secret = yield* Option.fromNullable(connection.secret).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectConnectionNotFoundError()),
  );

  yield* assertCircleAdmin({ paid, teamId });

  const ownPeer = {
    id: peer.id,
    connectionId: peer.connectionId,
    kind: peer.kind,
    role: peer.role,
    status: peer.status,
    teamId,
  };

  return { paid, ownPeer, connection: { ...connection, secret } };
});

export const loadHostConnectionForAdmin = Effect.fn("connect.loadHostConnectionForAdmin")(
  function* (connectionId: string) {
    const loaded = yield* loadConnectionForAdmin(connectionId);

    if (loaded.ownPeer.role !== "host") {
      return yield* new ConnectPeerStateError({ expected: "host" });
    }

    return loaded;
  },
);

interface ResolveActingSideOptions {
  readonly ownPeer: OwnPeer;
  readonly peerId: string;
}

export const resolveActingSide = ({ ownPeer, peerId }: ResolveActingSideOptions) => {
  if (ownPeer.role === "host") return Effect.succeed("host" as const);
  if (ownPeer.id === peerId) return Effect.succeed("peer" as const);

  return Effect.fail(
    new UnauthorizedError({ message: "Only the host circle can act on another peer" }),
  );
};
