import {
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { deterministicUlid } from "@reintersect/database/ulid";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { documentNode, paragraphNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Duration, Effect, Layer } from "effect";
import {
  CONNECT_CHAT_AGENT_MESSAGE_ID,
  CONNECT_CHAT_AGENT_TEXT,
  CONNECT_CHAT_CIRCLE_NAME,
  CONNECT_CHAT_CIRCLE_SLUG,
  CONNECT_CHAT_CONNECTION_ID,
  CONNECT_CHAT_CONVERSATION_ID,
  CONNECT_CHAT_CONVERSATION_TITLE,
  CONNECT_CHAT_FILED_COUNT,
  CONNECT_CHAT_HOST_PEER_ID,
  CONNECT_CHAT_INTERNAL_ID,
  CONNECT_CHAT_INTERNAL_TEXT,
  CONNECT_CHAT_LINK_NONCE,
  CONNECT_CHAT_MESSAGE_COUNT,
  CONNECT_CHAT_SLACK_PEER_ID,
  CONNECT_CHAT_TEAM_ID,
  CONNECT_CHAT_VIEWER_TOKEN,
  connectChatFiledId,
  connectChatFiledText,
  connectChatMessageId,
  connectChatMessageText,
} from "./connectChatData";
import { CONNECT_VIEWER_EXTERNAL_ID, CONNECT_VIEWER_NAME } from "./connectData";

const SEEDED_AT_MS = Date.UTC(2026, 8, 2, 9, 0);

const MESSAGE_GAP_MS = 7 * 60_000;

const VIEWER_SESSION_TTL = Duration.days(30);

interface SeedChatMessage {
  readonly id: string;
  readonly text: string;
  readonly authorId: string;
  readonly createdAtMs: number;
  readonly postId: string | null;
  readonly internal: boolean;
}

const at = (slot: number) => SEEDED_AT_MS + slot * MESSAGE_GAP_MS;

const LOOSE_MESSAGES: ReadonlyArray<SeedChatMessage> = Array.makeBy(
  CONNECT_CHAT_MESSAGE_COUNT,
  (index) => ({
    id: connectChatMessageId(index + 1),
    text: connectChatMessageText(index + 1),
    authorId: BRUNO_MEMBER_ID,
    createdAtMs: at(index + 1),
    postId: null,
    internal: false,
  }),
);

const HIDDEN_MESSAGES: ReadonlyArray<SeedChatMessage> = [
  {
    id: CONNECT_CHAT_INTERNAL_ID,
    text: CONNECT_CHAT_INTERNAL_TEXT,
    authorId: BRUNO_MEMBER_ID,
    createdAtMs: at(CONNECT_CHAT_MESSAGE_COUNT + 1),
    postId: null,
    internal: true,
  },
  {
    id: CONNECT_CHAT_AGENT_MESSAGE_ID,
    text: CONNECT_CHAT_AGENT_TEXT,
    authorId: CIRCLE_AGENT_ACTOR_ID,
    createdAtMs: at(CONNECT_CHAT_MESSAGE_COUNT + 2),
    postId: null,
    internal: false,
  },
];

const FILED_MESSAGES: ReadonlyArray<SeedChatMessage> = Array.makeBy(
  CONNECT_CHAT_FILED_COUNT,
  (index) => ({
    id: connectChatFiledId(index + 1),
    text: connectChatFiledText(index + 1),
    authorId: BRUNO_MEMBER_ID,
    createdAtMs: at(CONNECT_CHAT_MESSAGE_COUNT + 3 + index),
    postId: CONNECT_CHAT_CONVERSATION_ID,
    internal: false,
  }),
);

const SEEDED_MESSAGES = [...LOOSE_MESSAGES, ...HIDDEN_MESSAGES, ...FILED_MESSAGES];

const CONVERSATION_CREATED_AT = new Date(at(CONNECT_CHAT_MESSAGE_COUNT + 3));

const EMPTY_DOCUMENT = documentNode([paragraphNode()]);

const entryId = ({ id, createdAtMs }: SeedChatMessage) => deterministicUlid(createdAtMs, id);

const clearChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connectionId = CONNECT_CHAT_CONNECTION_ID;

  yield* db.connectViewerSession.deleteMany({ where: { connectionId } });
  yield* db.connectDelivery.deleteMany({ where: { connectionId } });
  yield* db.connectObject.deleteMany({ where: { connectionId } });
  yield* db.teamConnectionPeer.deleteMany({ where: { connectionId } });
  yield* db.teamConnection.deleteMany({ where: { id: connectionId } });
  yield* db.team.deleteMany({ where: { id: CONNECT_CHAT_TEAM_ID } });
});

const createChatCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: CONNECT_CHAT_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      name: CONNECT_CHAT_CIRCLE_NAME,
      slug: CONNECT_CHAT_CIRCLE_SLUG,
      emoji: "💬",
      description: "Day-to-day chat with the Lumen team.",
      external: true,
      visibility: "private",
      kind: "chat",
      createdAt: new Date(SEEDED_AT_MS),
      head: { create: { createdAt: new Date(SEEDED_AT_MS) } },
      teamMembers: {
        create: [{ memberId: BRUNO_MEMBER_ID, role: "owner", notificationMode: "relevant" }],
      },
    },
  });
});

const createChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: CONNECT_CHAT_CONVERSATION_ID,
      teamId: CONNECT_CHAT_TEAM_ID,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      fromChat: true,
      title: EMPTY_DOCUMENT,
      aiGeneratedTitle: CONNECT_CHAT_CONVERSATION_TITLE,
      content: EMPTY_DOCUMENT,
      createdAt: CONVERSATION_CREATED_AT,
      updatedAt: CONVERSATION_CREATED_AT,
      counts: {
        create: {
          commentCount: FILED_MESSAGES.length,
          eventCount: FILED_MESSAGES.length,
          updatedAt: CONVERSATION_CREATED_AT,
        },
      },
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(SEEDED_MESSAGES, ({ id, text, authorId, createdAtMs, postId, internal }) => ({
      id,
      teamId: CONNECT_CHAT_TEAM_ID,
      postId,
      authorId,
      content: textDocument(text),
      internal,
      filing: postId === null ? ("pending" as const) : ("machine" as const),
      createdAt: new Date(createdAtMs),
      updatedAt: new Date(createdAtMs),
    })),
  });
  yield* db.circleStreamEntry.createMany({
    data: Array.map(SEEDED_MESSAGES, (message) => ({
      id: entryId(message),
      teamId: CONNECT_CHAT_TEAM_ID,
      kind: "message" as const,
      messageId: message.id,
      createdAt: new Date(message.createdAtMs),
    })),
  });
  yield* db.teamMessageBoardPostEvent.createMany({
    data: Array.map(FILED_MESSAGES, (message) => ({
      id: entryId(message),
      rootPostId: CONNECT_CHAT_CONVERSATION_ID,
      parentId: null,
      replyId: message.id,
      sortPath: entryId(message),
    })),
  });
});

const createChatConnection = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connectedAt = new Date(SEEDED_AT_MS);

  yield* db.teamConnection.create({
    data: {
      id: CONNECT_CHAT_CONNECTION_ID,
      status: "active",
      hostPeerId: CONNECT_CHAT_HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: connectedAt,
      secret: { create: { linkNonce: CONNECT_CHAT_LINK_NONCE, rotatedAt: connectedAt } },
      peers: {
        create: [
          {
            id: CONNECT_CHAT_HOST_PEER_ID,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: CONNECT_CHAT_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
            joinedAt: connectedAt,
            createdAt: connectedAt,
          },
          {
            id: CONNECT_CHAT_SLACK_PEER_ID,
            kind: "slack",
            role: "peer",
            status: "active",
            chatChannelId: "CE2ESHARECHAT",
            chatChannelName: "lumen-chat",
            chatChannelKind: "text",
            displayName: "Lumen",
            joinedAt: connectedAt,
            createdAt: connectedAt,
            rosterCount: 1,
            rosterSyncedAt: connectedAt,
          },
        ],
      },
    },
  });
  yield* db.connectChannelMember.create({
    data: {
      peerId: CONNECT_CHAT_SLACK_PEER_ID,
      externalUserId: CONNECT_VIEWER_EXTERNAL_ID,
      displayName: CONNECT_VIEWER_NAME,
      state: "present",
      syncedAt: connectedAt,
    },
  });
});

const createChatViewerSession = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.connectViewerSession.create({
    data: {
      tokenHash: hashSecret(CONNECT_CHAT_VIEWER_TOKEN),
      connectionId: CONNECT_CHAT_CONNECTION_ID,
      peerId: CONNECT_CHAT_SLACK_PEER_ID,
      provider: "slack",
      externalUserId: CONNECT_VIEWER_EXTERNAL_ID,
      displayName: CONNECT_VIEWER_NAME,
      avatarUrl: null,
      linkNonceHash: hashSecret(CONNECT_CHAT_LINK_NONCE),
      checkedAt: new Date(now),
      expiresAt: new Date(now + Duration.toMillis(VIEWER_SESSION_TTL)),
    },
  });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

export const seedSharedConnectChat = () =>
  Effect.runPromise(
    Effect.all(
      [clearChat, createChatCircle, createChat, createChatConnection, createChatViewerSession],
      { discard: true },
    ).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seedConnectChat"),
      Effect.provide(SeedLayer),
    ),
  );
