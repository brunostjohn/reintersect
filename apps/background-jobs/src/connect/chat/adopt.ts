import type { ConnectChatProvider } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Number, Option, pipe } from "effect";

const ADOPT_CONCURRENCY = 4;

export interface AdoptImportedActorsOptions {
  readonly peerId: string;
  readonly provider: ConnectChatProvider;
  readonly sourceWorkspaceId: string;
}

interface ImportedPeopleWhereOptions extends Omit<AdoptImportedActorsOptions, "peerId"> {
  readonly organizationId: string;
}

const importedPeopleWhere = ({
  provider,
  sourceWorkspaceId,
  organizationId,
}: ImportedPeopleWhereOptions) =>
  Match.value(provider).pipe(
    Match.when("slack", (slack) => ({
      sourceWorkspaceId,
      import: { organizationId, provider: slack },
    })),
    Match.when("discord", (discord) => ({
      import: { organizationId, provider: discord, sourceWorkspaceId },
    })),
    Match.exhaustive,
  );

const loadAdoptingPeer = Effect.fn("connect.chat.loadAdoptingPeer")(function* (
  peerId: string,
  provider: ConnectChatProvider,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findFirst({
    where: { id: peerId, kind: provider, status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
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

export const adoptImportedActorsForChatPeer = Effect.fn("connect.chat.adoptImportedActors")(
  function* ({ peerId, provider, sourceWorkspaceId }: AdoptImportedActorsOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ "connect.peer_id": peerId, "connect.provider": provider });

    const peer = yield* loadAdoptingPeer(peerId, provider);

    if (Option.isNone(peer)) return 0;

    const people = yield* db.chatImportPerson.findMany({
      where: {
        ...importedPeopleWhere({
          provider,
          sourceWorkspaceId,
          organizationId: peer.value.hostOrganizationId,
        }),
        actor: { is: { kind: "imported" } },
      },
      orderBy: { createdAt: "asc" },
      select: { sourceUserId: true, actorId: true },
    });
    const sourceUserIds = Array.dedupe(Array.map(people, ({ sourceUserId }) => sourceUserId));
    const taken = yield* db.actor.findMany({
      where: { sourcePeerId: peerId, externalUserId: { in: sourceUserIds } },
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
        Option.map(Option.fromNullable(actorId), (id) => ({ id, externalUserId: sourceUserId })),
      ),
    );

    const adopted = yield* Effect.forEach(
      candidates,
      ({ id, externalUserId }) =>
        db.actor
          .updateMany({
            where: { id, kind: "imported" },
            data: {
              kind: "external",
              sourcePeerId: peerId,
              externalUserId,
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
