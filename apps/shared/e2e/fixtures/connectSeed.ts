import {
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Duration, Effect, Layer } from "effect";
import {
  CONNECT_CIRCLE_NAME,
  CONNECT_CIRCLE_SLUG,
  CONNECT_CONNECTION_ID,
  CONNECT_CONVERSATION_COUNT,
  CONNECT_ENDED_CIRCLE_NAME,
  CONNECT_ENDED_CIRCLE_SLUG,
  CONNECT_ENDED_CONNECTION_ID,
  CONNECT_ENDED_HOST_PEER_ID,
  CONNECT_ENDED_POST_ID,
  CONNECT_ENDED_POST_TITLE,
  CONNECT_ENDED_TEAM_ID,
  CONNECT_ENDED_VIEWER_TOKEN,
  CONNECT_HOST_PEER_ID,
  CONNECT_INTERNAL_REPLY_ID,
  CONNECT_INTERNAL_REPLY_TEXT,
  CONNECT_LINK_NONCE,
  CONNECT_REPLY_COUNT,
  CONNECT_TEAM_ID,
  CONNECT_THREAD_BODY,
  CONNECT_THREAD_ID,
  CONNECT_THREAD_TITLE,
  CONNECT_VIEWER_EXTERNAL_ID,
  CONNECT_VIEWER_NAME,
  CONNECT_VIEWER_TOKEN,
  connectConversationId,
  connectConversationTitle,
  connectReplyId,
  connectReplyText,
  connectSlackPeerId,
} from "$e2e/fixtures/connectData";

const SEEDED_AT_MS = Date.UTC(2026, 8, 1, 9, 0);

const HOUR_MS = 3_600_000;

const MINUTE_MS = 60_000;

const THREAD_REPLIES_FROM_MS = SEEDED_AT_MS + 100 * HOUR_MS;

const INTERNAL_REPLY_OFFSET_MS = 30_000;

const ENDED_AT = new Date(SEEDED_AT_MS + 200 * HOUR_MS);

const SEEDED_CONNECTION_IDS = [CONNECT_CONNECTION_ID, CONNECT_ENDED_CONNECTION_ID];

const SEEDED_TEAM_IDS = [CONNECT_TEAM_ID, CONNECT_ENDED_TEAM_ID];

const VIEWER_SESSION_TTL = Duration.days(30);

interface SeedReply {
  readonly id: string;
  readonly text: string;
  readonly createdAtMs: number;
  readonly internal: boolean;
}

interface SeedPost {
  readonly id: string;
  readonly teamId: string;
  readonly title: string;
  readonly body: string;
  readonly createdAtMs: number;
  readonly replyCount?: number;
}

interface SeedCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

interface SeedConnection {
  readonly id: string;
  readonly hostPeerId: string;
  readonly teamId: string;
  readonly revokedAt: Date | null;
}

export interface SeedViewerSession {
  readonly connectionId: string;
  readonly token: string;
}

const SEEDED_VIEWER_SESSIONS: ReadonlyArray<SeedViewerSession> = [
  { connectionId: CONNECT_CONNECTION_ID, token: CONNECT_VIEWER_TOKEN },
  { connectionId: CONNECT_ENDED_CONNECTION_ID, token: CONNECT_ENDED_VIEWER_TOKEN },
];

const postRow = ({ id, teamId, title, body, createdAtMs }: SeedPost) => ({
  id,
  teamId,
  authorId: BRUNO_MEMBER_ID,
  title: textDocument(title),
  content: textDocument(body),
  createdAt: new Date(createdAtMs),
  updatedAt: new Date(createdAtMs),
});

const postCountsRow = ({ id, createdAtMs, replyCount = 0 }: SeedPost) => ({
  id,
  commentCount: replyCount,
  eventCount: replyCount,
  updatedAt: new Date(createdAtMs),
});

const sharedReply = (index: number): SeedReply => ({
  id: connectReplyId(index),
  text: connectReplyText(index),
  createdAtMs: THREAD_REPLIES_FROM_MS + index * MINUTE_MS,
  internal: false,
});

const THREAD_REPLIES: ReadonlyArray<SeedReply> = [
  ...Array.makeBy(CONNECT_REPLY_COUNT, (index) => sharedReply(index + 1)),
  {
    id: CONNECT_INTERNAL_REPLY_ID,
    text: CONNECT_INTERNAL_REPLY_TEXT,
    createdAtMs:
      THREAD_REPLIES_FROM_MS + (CONNECT_REPLY_COUNT / 2) * MINUTE_MS + INTERNAL_REPLY_OFFSET_MS,
    internal: true,
  },
];

const SEEDED_POSTS: ReadonlyArray<SeedPost> = [
  ...Array.makeBy(CONNECT_CONVERSATION_COUNT, (index) => ({
    id: connectConversationId(index + 1),
    teamId: CONNECT_TEAM_ID,
    title: connectConversationTitle(index + 1),
    body: `Notes for checkpoint ${index + 1}: the rollout stays on schedule.`,
    createdAtMs: SEEDED_AT_MS + (index + 1) * HOUR_MS,
  })),
  {
    id: CONNECT_THREAD_ID,
    teamId: CONNECT_TEAM_ID,
    title: CONNECT_THREAD_TITLE,
    body: CONNECT_THREAD_BODY,
    createdAtMs: SEEDED_AT_MS,
    replyCount: THREAD_REPLIES.length,
  },
  {
    id: CONNECT_ENDED_POST_ID,
    teamId: CONNECT_ENDED_TEAM_ID,
    title: CONNECT_ENDED_POST_TITLE,
    body: "The beta closed with every item shipped.",
    createdAtMs: SEEDED_AT_MS,
  },
];

const replyEventId = ({ id, createdAtMs }: SeedReply) => deterministicUlid(createdAtMs, id);

const clearConnect = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connectionId = { in: SEEDED_CONNECTION_IDS };

  yield* db.connectViewerSession.deleteMany({ where: { connectionId } });
  yield* db.connectDelivery.deleteMany({ where: { connectionId } });
  yield* db.connectObject.deleteMany({ where: { connectionId } });
  yield* db.teamConnectionPeer.deleteMany({ where: { connectionId } });
  yield* db.teamConnection.deleteMany({ where: { id: connectionId } });
  yield* db.team.deleteMany({ where: { id: { in: SEEDED_TEAM_IDS } } });
});

const createCircle = Effect.fn("e2e.shared.seedConnect.circle")(function* ({
  id,
  name,
  slug,
}: SeedCircle) {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id,
      orgId: REINTERSECT_ORG_ID,
      name,
      slug,
      emoji: "🌅",
      description: "Launch planning with the Lumen team.",
      external: true,
      visibility: "private",
      kind: "posts",
      createdAt: new Date(SEEDED_AT_MS),
      head: { create: { createdAt: new Date(SEEDED_AT_MS) } },
      teamMembers: {
        create: [{ memberId: BRUNO_MEMBER_ID, role: "owner", notificationMode: "relevant" }],
      },
    },
  });
});

const createConversations = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.createMany({ data: Array.map(SEEDED_POSTS, postRow) });
  yield* db.teamMessageBoardPostCounts.createMany({ data: Array.map(SEEDED_POSTS, postCountsRow) });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(THREAD_REPLIES, ({ id, text, createdAtMs, internal }) => ({
      id,
      postId: CONNECT_THREAD_ID,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(text),
      internal,
      createdAt: new Date(createdAtMs),
      updatedAt: new Date(createdAtMs),
    })),
  });
  yield* db.teamMessageBoardPostEvent.createMany({
    data: Array.map(THREAD_REPLIES, (reply) => ({
      id: replyEventId(reply),
      rootPostId: CONNECT_THREAD_ID,
      parentId: null,
      replyId: reply.id,
      sortPath: buildSortPath(null, replyEventId(reply)),
    })),
  });
});

const createConnection = Effect.fn("e2e.shared.seedConnect.connection")(function* ({
  id,
  hostPeerId,
  teamId,
  revokedAt,
}: SeedConnection) {
  const db = yield* PrismaService;

  const connectedAt = new Date(SEEDED_AT_MS);

  yield* db.teamConnection.create({
    data: {
      id,
      status: revokedAt === null ? "active" : "revoked",
      revokedAt,
      hostPeerId,
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: connectedAt,
      secret: { create: { linkNonce: CONNECT_LINK_NONCE, rotatedAt: connectedAt } },
      peers: {
        create: [
          {
            id: hostPeerId,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
            joinedAt: connectedAt,
            createdAt: connectedAt,
          },
          {
            id: connectSlackPeerId(id),
            kind: "slack",
            role: "peer",
            status: revokedAt === null ? "active" : "revoked",
            chatChannelId: `C${id.replaceAll("-", "").toUpperCase()}`,
            chatChannelName: "lumen-launch",
            chatChannelKind: "text",
            displayName: "Lumen",
            joinedAt: connectedAt,
            disconnectedAt: revokedAt,
            createdAt: connectedAt,
          },
        ],
      },
    },
  });
});

const createViewerSessions = Effect.fn("e2e.shared.seedConnect.viewerSessions")(function* (
  sessions: ReadonlyArray<SeedViewerSession>,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.connectViewerSession.createMany({
    data: Array.map(sessions, ({ connectionId, token }) => ({
      tokenHash: hashSecret(token),
      connectionId,
      peerId: connectSlackPeerId(connectionId),
      provider: "slack" as const,
      externalUserId: CONNECT_VIEWER_EXTERNAL_ID,
      displayName: CONNECT_VIEWER_NAME,
      avatarUrl: null,
      linkNonceHash: hashSecret(CONNECT_LINK_NONCE),
      checkedAt: new Date(now),
      expiresAt: new Date(now + Duration.toMillis(VIEWER_SESSION_TTL)),
    })),
  });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

export const seedSharedConnect = () =>
  Effect.runPromise(
    Effect.all(
      [
        clearConnect,
        createCircle({ id: CONNECT_TEAM_ID, name: CONNECT_CIRCLE_NAME, slug: CONNECT_CIRCLE_SLUG }),
        createCircle({
          id: CONNECT_ENDED_TEAM_ID,
          name: CONNECT_ENDED_CIRCLE_NAME,
          slug: CONNECT_ENDED_CIRCLE_SLUG,
        }),
        createConversations,
        createConnection({
          id: CONNECT_CONNECTION_ID,
          hostPeerId: CONNECT_HOST_PEER_ID,
          teamId: CONNECT_TEAM_ID,
          revokedAt: null,
        }),
        createConnection({
          id: CONNECT_ENDED_CONNECTION_ID,
          hostPeerId: CONNECT_ENDED_HOST_PEER_ID,
          teamId: CONNECT_ENDED_TEAM_ID,
          revokedAt: ENDED_AT,
        }),
        createViewerSessions(SEEDED_VIEWER_SESSIONS),
      ],
      { discard: true },
    ).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seedConnect"),
      Effect.provide(SeedLayer),
    ),
  );

export const seedConnectViewerSession = (session: SeedViewerSession) =>
  Effect.runPromise(
    createViewerSessions([session]).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seedConnect.viewerSession"),
      Effect.provide(SeedLayer),
    ),
  );
