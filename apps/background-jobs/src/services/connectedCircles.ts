import type { MemoryScope } from "@reintersect/agent-memory";
import type {
  ActorKind,
  ConnectChatChannelKind,
  ConnectPeerRole,
  TeamConnectionPeer,
} from "@reintersect/database/generatedClient";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const CONNECT_LOCAL_AUTHOR_KINDS = [
  "app",
  "imported",
  "agent",
] as const satisfies ReadonlyArray<ActorKind>;

const SHARED_AUTHOR_WHERE = { kind: { notIn: [...CONNECT_LOCAL_AUTHOR_KINDS] } };

export const CONNECT_SHARED_REPLY_WHERE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  author: SHARED_AUTHOR_WHERE,
  OR: [
    { repliesToId: null },
    { repliesTo: { is: { internal: false, author: SHARED_AUTHOR_WHERE } } },
  ],
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const CONNECT_MIRRORED_CHAT_MESSAGE_WHERE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  streamEntry: { isNot: null },
  author: SHARED_AUTHOR_WHERE,
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const UNMIRRORED_PERSON_MESSAGE_WHERE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  streamEntry: { is: null },
  author: SHARED_AUTHOR_WHERE,
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const THREAD_ONLY_CHANNEL_KINDS = [
  "forum",
  "media",
] as const satisfies ReadonlyArray<ConnectChatChannelKind>;

const LIVE_THREAD_ONLY_PEER_WHERE = {
  status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
  chatChannelKind: { in: [...THREAD_ONLY_CHANNEL_KINDS] },
} satisfies Prisma.TeamConnectionPeerWhereInput;

const reintersectPartnerWhere = (own: ConnectPeerRole, partner: ConnectPeerRole) =>
  ({
    role: own,
    status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
    connection: {
      peers: {
        some: {
          kind: "reintersect",
          role: partner,
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
        },
        none: LIVE_THREAD_ONLY_PEER_WHERE,
      },
    },
  }) satisfies Prisma.TeamConnectionPeerWhereInput;

const CHAT_MIRRORED_CIRCLE_WHERE = {
  OR: [
    {
      connectPeer: {
        is: {
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
          connection: {
            peers: {
              some: {
                kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
                status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
                OR: [
                  { chatChannelKind: null },
                  { chatChannelKind: { notIn: [...THREAD_ONLY_CHANNEL_KINDS] } },
                ],
              },
            },
          },
        },
      },
    },
    { connectPeer: { is: reintersectPartnerWhere("host", "peer") } },
    { connectPeer: { is: reintersectPartnerWhere("peer", "host") } },
  ],
} satisfies Prisma.TeamWhereInput;

export const CONNECT_SHARED_CHAT_CONVERSATION_WHERE = {
  fromChat: true,
  team: CHAT_MIRRORED_CIRCLE_WHERE,
  comments: {
    some: CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
    none: UNMIRRORED_PERSON_MESSAGE_WHERE,
  },
} satisfies Prisma.TeamMessageBoardPostWhereInput;

export const CONNECT_SHARED_POST_WHERE = {
  appStreamId: null,
  OR: [{ author: SHARED_AUTHOR_WHERE }, CONNECT_SHARED_CHAT_CONVERSATION_WHERE],
} satisfies Prisma.TeamMessageBoardPostWhereInput;

export const CONNECT_CROSSABLE_MEMORY_PROVENANCE_WHERE = {
  sourceKind: { not: "connector" },
} satisfies Prisma.AgentMemoryProvenanceWhereInput;

export const connectReaderStart = ({
  joinedAt,
  createdAt,
}: Pick<TeamConnectionPeer, "joinedAt" | "createdAt">) => joinedAt ?? createdAt;

export const connectReadableSince = (since: Option.Option<Date>) =>
  Option.match(since, {
    onNone: () => ({}),
    onSome: (start) => ({ createdAt: { gte: start } }),
  });

export const connectSharedReplyWhere = (requestReplyId: Option.Option<string>) =>
  ({
    OR: [
      ...Option.toArray(Option.map(requestReplyId, (id) => ({ id }))),
      CONNECT_SHARED_REPLY_WHERE,
    ],
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const connectedPeers = Effect.fn("connect.connectedPeers")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(teamIds)) return [];

  const peers = yield* db.teamConnectionPeer.findMany({
    where: {
      teamId: { in: Array.dedupe(teamIds) },
      status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
    },
    select: {
      id: true,
      teamId: true,
      connection: {
        select: {
          peers: {
            where: { status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
            select: { id: true },
          },
        },
      },
    },
  });

  return Array.filterMap(peers, ({ connection, id, teamId }) =>
    pipe(
      Option.fromNullable(teamId),
      Option.filter(() => Array.some(connection.peers, (other) => other.id !== id)),
      Option.map((circleId) => ({ peerId: id, teamId: circleId })),
    ),
  );
});

export const connectedCircleIds = Effect.fn("connect.connectedCircleIds")(
  (teamIds: ReadonlyArray<string>) =>
    connectedPeers(teamIds).pipe(
      Effect.map((peers) => HashSet.fromIterable(Array.map(peers, ({ teamId }) => teamId))),
    ),
);

export const connectedCirclePeerId = Effect.fn("connect.connectedCirclePeerId")((teamId: string) =>
  connectedPeers([teamId]).pipe(
    Effect.map((peers) => Option.map(Array.head(peers), ({ peerId }) => peerId)),
  ),
);

export const connectedCircleScopes = (
  granted: ReadonlyArray<MemoryScope>,
  connected: HashSet.HashSet<string>,
) =>
  Array.filter(granted, (scope) => scope.kind === "circle" && HashSet.has(connected, scope.teamId));

export const crossableMemoryIds = Effect.fn("connect.crossableMemoryIds")(function* (
  memoryIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memoryIds)) return HashSet.empty<string>();

  const rows = yield* db.agentMemory.findMany({
    where: {
      id: { in: Array.dedupe(memoryIds) },
      provenance: { some: CONNECT_CROSSABLE_MEMORY_PROVENANCE_WHERE },
    },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(rows, ({ id }) => id));
});

export interface HostCrossesConnectionOptions {
  readonly postId: string;
  readonly commentId: string | null;
}

export const hostCrossesConnection = Effect.fn("connect.hostCrossesConnection")(function* ({
  postId,
  commentId,
}: HostCrossesConnectionOptions) {
  const db = yield* PrismaService;

  const sharedPost = { id: postId, ...CONNECT_SHARED_POST_WHERE };
  const crossing = yield* Option.match(Option.fromNullable(commentId), {
    onNone: () => db.teamMessageBoardPost.count({ where: sharedPost }),
    onSome: (id) =>
      db.teamMessageBoardPostComment.count({
        where: { id, post: { is: sharedPost }, ...CONNECT_SHARED_REPLY_WHERE },
      }),
  });

  return crossing > 0;
});

export const chatMessageCrossesConnection = Effect.fn("connect.chatMessageCrossesConnection")(
  function* (commentId: string) {
    const db = yield* PrismaService;

    const crossing = yield* db.teamMessageBoardPostComment.count({
      where: { id: commentId, postId: null, ...CONNECT_MIRRORED_CHAT_MESSAGE_WHERE },
    });

    return crossing > 0;
  },
);
