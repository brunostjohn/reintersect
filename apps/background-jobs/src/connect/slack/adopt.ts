import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Number, Option, pipe } from "effect";

const ADOPT_CONCURRENCY = 4;

export interface AdoptImportedActorsOptions {
  readonly peerId: string;
  readonly slackTeamId: string;
}

const loadAdoptingPeer = Effect.fn("connect.slack.loadAdoptingPeer")(function* (peerId: string) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findFirst({
    where: { id: peerId, kind: "slack", status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
    select: {
      displayName: true,
      connection: {
        select: { peers: { where: { role: "host" }, select: { organizationId: true } } },
      },
    },
  });

  return pipe(
    Option.fromNullable(peer),
    Option.flatMap(({ displayName, connection }) =>
      pipe(
        Array.head(connection.peers),
        Option.flatMap(({ organizationId }) => Option.fromNullable(organizationId)),
        Option.map((hostOrganizationId) => ({ displayName, hostOrganizationId })),
      ),
    ),
  );
});

export const adoptImportedActorsForSlackPeer = Effect.fn("connect.slack.adoptImportedActors")(
  function* ({ peerId, slackTeamId }: AdoptImportedActorsOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ "connect.peer_id": peerId });

    const peer = yield* loadAdoptingPeer(peerId);

    if (Option.isNone(peer)) return 0;

    const people = yield* db.chatImportPerson.findMany({
      where: {
        sourceWorkspaceId: slackTeamId,
        import: { organizationId: peer.value.hostOrganizationId },
        actor: { is: { kind: "imported" } },
      },
      orderBy: { createdAt: "asc" },
      select: { sourceUserId: true, actorId: true },
    });
    const slackUserIds = Array.dedupe(Array.map(people, ({ sourceUserId }) => sourceUserId));
    const taken = yield* db.actor.findMany({
      where: { sourcePeerId: peerId, externalUserId: { in: slackUserIds } },
      select: { externalUserId: true },
    });
    const takenIds = HashSet.fromIterable(
      Array.filterMap(taken, ({ externalUserId }) => Option.fromNullable(externalUserId)),
    );
    const candidates = pipe(
      people,
      Array.dedupeWith((left, right) => left.sourceUserId === right.sourceUserId),
      Array.filter(({ sourceUserId }) => !HashSet.has(takenIds, sourceUserId)),
      Array.filterMap(({ sourceUserId, actorId }) =>
        Option.map(Option.fromNullable(actorId), (id) => ({ id, slackUserId: sourceUserId })),
      ),
    );

    const adopted = yield* Effect.forEach(
      candidates,
      ({ id, slackUserId }) =>
        db.actor
          .updateMany({
            where: { id, kind: "imported" },
            data: {
              kind: "external",
              sourcePeerId: peerId,
              externalUserId: slackUserId,
              externalWorkspaceName: peer.value.displayName,
            },
          })
          .pipe(
            Effect.map(({ count }) => count),
            Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(0)),
          ),
      { concurrency: ADOPT_CONCURRENCY },
    );
    const adoptedCount = Number.sumAll(adopted);

    yield* Effect.annotateCurrentSpan({
      "connect.adopt.candidates": candidates.length,
      "connect.adopt.adopted": adoptedCount,
    });

    return adoptedCount;
  },
);
