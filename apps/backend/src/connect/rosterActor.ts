import type { Paid } from "#middleware/paid/definition";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { ensureReintersectRosterActor } from "./reintersectRosterActor";

const dbFailure = (message: string) => () => new DbError({ message });

export interface EnsureRosterActorOptions {
  readonly paid: Paid;
  readonly peerId: string;
  readonly externalUserId: string;
}

export const ensureRosterActor = Effect.fn("connect.ensureRosterActor")(function* ({
  paid,
  peerId,
  externalUserId,
}: EnsureRosterActorOptions) {
  const db = yield* PrismaService;

  const reintersectActor = yield* ensureReintersectRosterActor({ paid, peerId, externalUserId });

  if (Option.isSome(reintersectActor)) return reintersectActor.value;

  const receiving = { in: [...CONNECT_RECEIVING_PEER_STATUSES] };
  const row = yield* db.connectChannelMember
    .findFirst({
      where: {
        peerId,
        externalUserId,
        state: "present",
        isBot: false,
        forgottenAt: null,
        peer: {
          kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
          status: receiving,
          connection: {
            peers: {
              some: {
                kind: "reintersect",
                status: receiving,
                team: teamAccessibleBy({
                  memberId: paid.member.id,
                  orgId: paid.org.id,
                  userId: paid.user.id,
                }),
              },
            },
          },
        },
      },
      select: {
        id: true,
        actorId: true,
        displayName: true,
        avatarUrl: true,
        peer: { select: { displayName: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the roster member")));
  const member = yield* Option.fromNullable(row).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectPeerNotFoundError()),
  );

  yield* Effect.annotateCurrentSpan({ "connect.peer_id": peerId });

  if (member.actorId !== null) return { actorId: member.actorId };

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const actor = yield* db.actor.upsert({
          where: { sourcePeerId_externalUserId: { sourcePeerId: peerId, externalUserId } },
          create: {
            kind: "external",
            sourcePeerId: peerId,
            externalUserId,
            displayName: member.displayName,
            avatarUrl: member.avatarUrl,
            externalWorkspaceName: member.peer.displayName,
          },
          update: {},
          select: { id: true },
        });

        yield* db.connectChannelMember.update({
          where: { id: member.id },
          data: { actorId: actor.id },
        });

        return { actorId: actor.id };
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to link the roster member")));
});
