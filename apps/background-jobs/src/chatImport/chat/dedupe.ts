import type { ChatCircleTarget, ChatSliceRow } from "#chatImport/chat/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { mirrorKey } from "#chatImport/chat/plan";

const LIVE_PEER_STATUSES: ReadonlyArray<string> = ["invited", "active", "paused"];

const MirroredRows = Schema.Array(
  Schema.Struct({ chatChannelId: Schema.String, messageId: Schema.String }),
);

export interface MirrorPeer {
  readonly peerId: string;
  readonly chatChannelId: string;
}

export const loadMirrorPeers = Effect.fn("chatImport.chat.loadMirrorPeers")(function* ({
  teamId,
  scope,
}: Pick<ChatCircleTarget, "teamId" | "scope">) {
  const db = yield* PrismaService;

  const own = yield* db.teamConnectionPeer.findUnique({
    where: { teamId },
    select: {
      id: true,
      connection: {
        select: {
          peers: {
            select: {
              id: true,
              kind: true,
              status: true,
              chatChannelId: true,
              chatInstallation: { select: { externalWorkspaceId: true } },
            },
          },
        },
      },
    },
  });

  return Array.filterMap(own?.connection.peers ?? [], (peer) =>
    Option.map(
      Option.filter(
        Option.fromNullable(peer.chatChannelId),
        () =>
          peer.id !== own?.id &&
          peer.kind === scope.provider &&
          Array.contains(LIVE_PEER_STATUSES, peer.status) &&
          scope.sourceWorkspaceId !== null &&
          peer.chatInstallation?.externalWorkspaceId === scope.sourceWorkspaceId,
      ),
      (chatChannelId): MirrorPeer => ({ peerId: peer.id, chatChannelId }),
    ),
  );
});

interface LoadMirroredOptions {
  readonly peers: ReadonlyArray<MirrorPeer>;
  readonly rows: ReadonlyArray<ChatSliceRow>;
}

export const loadMirroredMessages = Effect.fn("chatImport.chat.loadMirrored")(function* ({
  peers,
  rows,
}: LoadMirroredOptions) {
  const db = yield* PrismaService;

  const channelIds = HashSet.fromIterable(Array.map(peers, ({ chatChannelId }) => chatChannelId));
  const candidates = Array.filter(rows, ({ sourceChannelId }) =>
    HashSet.has(channelIds, sourceChannelId),
  );

  if (!Array.isNonEmptyReadonlyArray(candidates)) return HashSet.empty<string>();

  const peerIds = Array.map(peers, ({ peerId }) => peerId);
  const messageIds = Array.dedupe(Array.map(candidates, ({ sourceMessageId }) => sourceMessageId));
  const mirrored = yield* db
    .$queryRaw(Prisma.sql`
      SELECT peer."chatChannelId" AS "chatChannelId", object."originRowId" AS "messageId"
      FROM "ConnectObject" AS object
      JOIN "TeamConnectionPeer" AS peer ON peer."id" = object."originPeerId"
      WHERE object."originPeerId" = ANY(${peerIds}::text[])
        AND object."originRowId" = ANY(${messageIds}::text[])
      UNION
      SELECT peer."chatChannelId" AS "chatChannelId", replica."chatMessageId" AS "messageId"
      FROM "ConnectReplica" AS replica
      JOIN "TeamConnectionPeer" AS peer ON peer."id" = replica."peerId"
      WHERE replica."peerId" = ANY(${peerIds}::text[])
        AND replica."chatMessageId" = ANY(${messageIds}::text[])
    `)
    .pipe(Effect.flatMap((found) => Schema.decodeUnknown(MirroredRows)(found).pipe(Effect.orDie)));

  return HashSet.fromIterable(
    Array.map(mirrored, ({ chatChannelId, messageId }) => mirrorKey(chatChannelId, messageId)),
  );
});
