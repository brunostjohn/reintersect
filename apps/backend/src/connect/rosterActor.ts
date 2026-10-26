import type { Prisma } from "@reintersect/database";
import type { Paid } from "#middleware/paid/definition";
import type { ConnectRosterTargetKind } from "./types";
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

interface RosterTarget {
  readonly kind: ConnectRosterTargetKind;
  readonly rowId: string;
  readonly actorId: string | null;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly workspaceName: string;
}

const reachablePeer = (paid: Paid) => {
  const receiving = { in: [...CONNECT_RECEIVING_PEER_STATUSES] };

  return {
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
  } satisfies Prisma.TeamConnectionPeerWhereInput;
};

const rosterTarget = Effect.fn("connect.rosterTarget")(function* ({
  paid,
  peerId,
  externalUserId,
}: EnsureRosterActorOptions) {
  const db = yield* PrismaService;

  const peer = reachablePeer(paid);
  const member = yield* db.connectChannelMember
    .findFirst({
      where: { peerId, externalUserId, state: "present", forgottenAt: null, peer },
      select: {
        id: true,
        actorId: true,
        displayName: true,
        avatarUrl: true,
        isBot: true,
        peer: { select: { displayName: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the roster member")));

  if (member !== null) {
    return Option.some<RosterTarget>({
      kind: member.isBot ? "app" : "person",
      rowId: member.id,
      actorId: member.actorId,
      displayName: member.displayName,
      avatarUrl: member.avatarUrl,
      workspaceName: member.peer.displayName,
    });
  }

  const group = yield* db.connectChatUserGroup
    .findFirst({
      where: { peerId, externalGroupId: externalUserId, peer },
      select: { id: true, actorId: true, handle: true, peer: { select: { displayName: true } } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the user group")));

  return Option.map(
    Option.fromNullable(group),
    (found): RosterTarget => ({
      kind: "group",
      rowId: found.id,
      actorId: found.actorId,
      displayName: found.handle,
      avatarUrl: null,
      workspaceName: found.peer.displayName,
    }),
  );
});

export const ensureRosterActor = Effect.fn("connect.ensureRosterActor")(function* (
  options: EnsureRosterActorOptions,
) {
  const db = yield* PrismaService;

  const { peerId, externalUserId } = options;
  const reintersectActor = yield* ensureReintersectRosterActor(options);

  if (Option.isSome(reintersectActor)) {
    return { ...reintersectActor.value, kind: "person" as const };
  }

  const target = yield* rosterTarget(options).pipe(
    Effect.flatMap(
      Option.match({ onNone: () => new ConnectPeerNotFoundError(), onSome: Effect.succeed }),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "connect.peer_id": peerId,
    "connect.target_kind": target.kind,
  });

  if (target.actorId !== null) return { actorId: target.actorId, kind: target.kind };

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const actor = yield* db.actor.upsert({
          where: { sourcePeerId_externalUserId: { sourcePeerId: peerId, externalUserId } },
          create: {
            kind: "external",
            sourcePeerId: peerId,
            externalUserId,
            displayName: target.displayName,
            avatarUrl: target.avatarUrl,
            externalWorkspaceName: target.workspaceName,
          },
          update: {},
          select: { id: true },
        });

        const link = { where: { id: target.rowId }, data: { actorId: actor.id } };

        yield* Effect.if(target.kind === "group", {
          onTrue: () => db.connectChatUserGroup.updateMany(link),
          onFalse: () => db.connectChannelMember.updateMany(link),
        });

        return { actorId: actor.id, kind: target.kind };
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to link the roster member")));
});
