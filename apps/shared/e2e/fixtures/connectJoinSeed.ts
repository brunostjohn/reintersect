import {
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Layer } from "effect";
import {
  JOIN_CIRCLE_EMOJI,
  JOIN_CIRCLE_NAME,
  JOIN_CIRCLE_SLUG,
  JOIN_CONNECTION_ID,
  JOIN_CONSUMED_TOKEN,
  JOIN_EXPIRED_TOKEN,
  JOIN_HOST_PEER_ID,
  JOIN_LINK_NONCE,
  JOIN_OPEN_TOKEN,
  JOIN_SEEDED_TOKENS,
  JOIN_TEAM_ID,
} from "$e2e/fixtures/connectJoinData";

const SEEDED_AT = new Date(Date.UTC(2026, 8, 1, 9, 0));

const OPEN_FOR = Duration.days(3650);

const clearJoin = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.connectInvite.deleteMany({ where: { id: { in: JOIN_SEEDED_TOKENS } } });
  yield* db.teamConnectionPeer.deleteMany({ where: { connectionId: JOIN_CONNECTION_ID } });
  yield* db.teamConnection.deleteMany({ where: { id: JOIN_CONNECTION_ID } });
  yield* db.team.deleteMany({ where: { id: JOIN_TEAM_ID } });
});

const createCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: JOIN_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      name: JOIN_CIRCLE_NAME,
      slug: JOIN_CIRCLE_SLUG,
      emoji: JOIN_CIRCLE_EMOJI,
      external: true,
      visibility: "private",
      createdAt: SEEDED_AT,
      head: { create: { createdAt: SEEDED_AT } },
      teamMembers: {
        create: [{ memberId: BRUNO_MEMBER_ID, role: "owner", notificationMode: "relevant" }],
      },
    },
  });
});

const createConnection = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      id: JOIN_CONNECTION_ID,
      status: "active",
      hostPeerId: JOIN_HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: SEEDED_AT,
      secret: { create: { linkNonce: JOIN_LINK_NONCE, rotatedAt: SEEDED_AT } },
      peers: {
        create: [
          {
            id: JOIN_HOST_PEER_ID,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: JOIN_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
            joinedAt: SEEDED_AT,
            createdAt: SEEDED_AT,
          },
        ],
      },
    },
  });
});

interface SeedInvite {
  readonly id: string;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
}

const inviteRow = ({ id, expiresAt, consumedAt }: SeedInvite) => ({
  id,
  connectionId: JOIN_CONNECTION_ID,
  createdByMemberId: BRUNO_MEMBER_ID,
  createdAt: SEEDED_AT,
  expiresAt,
  consumedAt,
});

const createInvites = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const openUntil = new Date(now + Duration.toMillis(OPEN_FOR));

  yield* db.connectInvite.createMany({
    data: [
      inviteRow({ id: JOIN_OPEN_TOKEN, expiresAt: openUntil, consumedAt: null }),
      inviteRow({ id: JOIN_EXPIRED_TOKEN, expiresAt: SEEDED_AT, consumedAt: null }),
      inviteRow({ id: JOIN_CONSUMED_TOKEN, expiresAt: openUntil, consumedAt: SEEDED_AT }),
    ],
  });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

export const seedSharedConnectJoin = () =>
  Effect.runPromise(
    Effect.all([clearJoin, createCircle, createConnection, createInvites], { discard: true }).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seedConnectJoin"),
      Effect.provide(SeedLayer),
    ),
  );
