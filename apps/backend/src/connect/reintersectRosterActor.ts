import type { EnsureRosterActorOptions } from "./rosterActor";
import { ORIGIN_ACTOR_SELECT, resolveExternalActor } from "@reintersect/background-jobs/services";
import {
  PrismaService,
  PrismaTransactionClientService,
  teamAccessibleBy,
} from "@reintersect/database";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";

export const ensureReintersectRosterActor = Effect.fn("connect.ensureReintersectRosterActor")(
  function* ({ paid, peerId, externalUserId }: EnsureRosterActorOptions) {
    const db = yield* PrismaService;

    const peer = yield* db.teamConnectionPeer
      .findFirst({
        where: {
          id: peerId,
          kind: "reintersect",
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
          team: {
            teamMembers: {
              some: {
                disabled: false,
                member: { deactivated: false, actor: { id: externalUserId } },
              },
            },
          },
          connection: {
            status: { in: ["active", "paused"] },
            peers: {
              some: {
                id: { not: peerId },
                kind: "reintersect",
                status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
                team: teamAccessibleBy({
                  memberId: paid.member.id,
                  orgId: paid.org.id,
                  userId: paid.user.id,
                }),
              },
            },
          },
        },
        include: { connection: { include: { secret: true } } },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the roster member" })));

    if (peer === null) return Option.none();

    const originActor = yield* db.actor
      .findUnique({
        where: { id: externalUserId },
        select: ORIGIN_ACTOR_SELECT,
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to load the roster member" })),
        Effect.flatMap(Option.fromNullable),
        Effect.catchTag("NoSuchElementException", () => new ConnectPeerNotFoundError()),
      );
    const secret = yield* Option.fromNullable(peer.connection.secret).pipe(
      Effect.catchTag("NoSuchElementException", () => new ConnectPeerNotFoundError()),
    );
    const actor = yield* db
      .$transaction(
        Effect.gen(function* () {
          const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(
            Effect.orDie,
          );

          return yield* resolveExternalActor({
            tx,
            sourcePeer: peer,
            originActor,
            originOrgName: peer.displayName,
            linkNonce: secret.linkNonce,
          });
        }),
      )
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to link the roster member" })));

    return Option.some({ actorId: actor.id });
  },
);
