import type { StartCircleChatOptions } from "#circleAgent/writeTypes";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { withoutTypographicDashes } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { at, createAllDbsLayer, seedConversation } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Exit, Layer, Option, Order } from "effect";
import { vi } from "vitest";
import { AgentRunModelUnavailableError, AgentWriteAccessLostError } from "#circleAgent/writeTypes";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const titles = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock("#ai/createTitle", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    createTitle: (options: unknown) =>
      EffectRuntime.sync(() => {
        titles.calls.push(options);
      }),
  };
});

const { CIRCLE_CHAT_NOTIFICATION_DELAY, startCircleChat } = await import("#circleAgent/chatWrite");

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const FIXTURE_MODEL_ID = "fixture:echo";

const REQUEST = "Where did we land on the EU freeze window?";

const BRIEF = "Maya and Bruno are picking the EU freeze window and who owns the rollback.";

const ANSWER = "The window opens Monday — Theo owns the rollback.";

const PLAIN_REQUEST = "Where did we land, @Bruno";

const TEST_TIMEOUT = { timeout: 30_000 };

const TestDbLayer = createAllDbsLayer({ seed: true });

const WriteLayer = Layer.mergeAll(
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(true),
  } as never),
  makeUserModelCredentialsTestLayer({ hasCredentials: false }),
  KeyValueStore.layerMemory,
);

const TestLayer = Layer.merge(TestDbLayer, NotificationsTestLayer);

const withFixtureModels = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["AGENT_FIXTURE_MODELS", "true"],
      ["IN_PLAYWRIGHT", "true"],
    ]),
  ).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv())),
);

const seedFixtureModel = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({
    memberId: FABIA_MEMBER_ID,
    lastMessageAt: at(0),
  });

  yield* db.memberAgentConversation.update({
    where: { id: conversationId },
    data: { modelId: FIXTURE_MODEL_ID, modelProvider: "AnthropicClaudeCode" },
  });
});

const REQUEST_CONTENT = documentNode([
  paragraphNode([textNode("Where did we land, "), personMentionNode(BRUNO_MEMBER_ID, "Bruno")]),
  { type: "image", attrs: { id: "asset_1" } },
]);

const disconnectAllHandsCopy = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: {
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      },
    },
  });
});

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  const root = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: REQUEST_CONTENT,
    },
  });

  yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      repliesToId: root.id,
      content: documentNode([paragraphNode([textNode("Monday works for me.")])]),
    },
  });

  return root.id;
});

const seedThreadWithImage = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rootId = createId();
  const fileId = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: rootId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: documentNode([
        paragraphNode([textNode("Here is the rollback plan.")]),
        { type: "image", attrs: { id: fileId } },
        { type: "image", attrs: { id: "asset_missing" } },
      ]),
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: fileId,
      fileName: "plan.png",
      mimeType: "image/png",
      fileSize: 1,
      memberId: FABIA_MEMBER_ID,
      uploadLocation: "Comment",
      locationId: rootId,
      bucket: "attachments",
      objectUrl: `comments/${rootId}/plan.png`,
      status: "Uploaded",
    },
  });

  return { rootId, fileId };
});

const chatOptions = (threadRootId: string): StartCircleChatOptions => ({
  turn: {
    agentReplyId: createId(),
    decisionRunId: createId(),
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    resultDecisionId: createId(),
    runConversationId: createId(),
    chatConversationId: createId(),
    sourceReplyId: threadRootId,
    threadRootId,
  },
  member: fabia,
  threadRootId,
  brief: BRIEF,
  request: REQUEST,
  answer: ANSWER,
});

const startChat = (options: StartCircleChatOptions) =>
  startCircleChat(options).pipe(Effect.provide(WriteLayer)) as Effect.Effect<
    void,
    unknown,
    PrismaService
  >;

describe("startCircleChat", () => {
  it.effect(
    "moves the thread into a chat with the repliers, the request and the answer",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        titles.calls.length = 0;
        yield* seedFixtureModel;
        const threadRootId = yield* seedThread;
        const options = chatOptions(threadRootId);
        const chatId = options.turn.chatConversationId;

        yield* startChat(options);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: chatId },
          include: {
            participants: true,
            userMessages: true,
            assistantMessages: { include: { segments: { where: { kind: "text" } } } },
            sharedWithCircles: true,
            state: true,
          },
        });

        expect(conversation).toMatchObject({
          purpose: "chat",
          memberId: FABIA_MEMBER_ID,
          initiatedFromPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          initiatedFromReplyId: threadRootId,
          modelId: FIXTURE_MODEL_ID,
          state: { messageCount: 2 },
        });
        expect(conversation.title).not.toMatch(/^Execute: /);
        expect(conversation.title).toBeTruthy();
        expect(
          Array.sort(
            Array.map(conversation.participants, ({ memberId }) => memberId),
            Order.string,
          ),
        ).toEqual(Array.sort([FABIA_MEMBER_ID, BRUNO_MEMBER_ID], Order.string));
        expect(conversation.sharedWithCircles).toMatchObject([
          { teamId: ALL_HANDS_TEAM_ID, permission: "readWrite" },
        ]);
        expect(conversation.userMessages[0]?.content).toEqual(
          documentNode([
            paragraphNode([
              textNode("Where did we land, "),
              personMentionNode(BRUNO_MEMBER_ID, "Bruno"),
            ]),
          ]),
        );
        expect(JSON.stringify(conversation.assistantMessages[0]?.segments)).toContain(
          "The window opens Monday, Theo owns the rollback.",
        );
        yield* Effect.promise(() => vi.waitFor(() => expect(titles.calls).toHaveLength(1)));
        expect(titles.calls[0]).toMatchObject({
          chatId,
          userId: FABIA_USER_ID,
          transform: withoutTypographicDashes,
          uiMessages: [{ role: "user", parts: [{ type: "text", text: PLAIN_REQUEST }] }],
        });
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "attaches the request's own files and leaves out what the asker can't open",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtureModel;
        const { rootId, fileId } = yield* seedThreadWithImage;
        const options = chatOptions(rootId);

        yield* startChat(options);

        const attachments = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessage: { conversationId: options.turn.chatConversationId } },
          select: { fileUploadId: true, position: true },
        });

        expect(attachments).toEqual([{ fileUploadId: fileId, position: 0 }]);
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "retains chat tray attachments when moving the request into an agent chat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtureModel;
        const rootId = yield* seedThread;
        const fileId = createId();

        yield* db.fileUpload.create({
          data: {
            id: fileId,
            fileName: "spec.pdf",
            mimeType: "application/pdf",
            fileSize: 3,
            memberId: FABIA_MEMBER_ID,
            uploadLocation: "Comment",
            locationId: rootId,
            commentId: rootId,
            teamId: ALL_HANDS_TEAM_ID,
            bucket: "aphrodite",
            objectUrl: fileId,
            status: "Uploaded",
          },
        });

        const options = chatOptions(rootId);

        yield* startChat(options);

        const attachments = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessage: { conversationId: options.turn.chatConversationId } },
          select: { fileUploadId: true, position: true },
        });

        expect(attachments).toEqual([{ fileUploadId: fileId, position: 0 }]);
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "starts the chat's memory cursor after the seeded answer",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtureModel;
        const options = chatOptions(yield* seedThread);
        const conversationId = options.turn.chatConversationId;

        yield* startChat(options);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
          select: { id: true, sortPath: true, assistantMessageId: true },
        });
        const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
          where: { conversationId },
        });
        const answer = Option.getOrThrow(Array.last(events));

        expect(events).toHaveLength(3);
        expect(answer.assistantMessageId).not.toBeNull();
        expect(cursor).toMatchObject({
          lastExtractedEventId: answer.id,
          lastExtractedSortPath: answer.sortPath,
        });
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "notifies the asker once the title has had time to settle",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;

        yield* seedFixtureModel;
        const options = chatOptions(yield* seedThread);
        const conversationId = options.turn.chatConversationId;

        yield* startChat(options);

        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "agent-conversation-initiated",
            payload: { conversationId, body: PLAIN_REQUEST, reason: "circleThread" },
            idempotencyKey: conversationId,
            actorId: undefined,
            options: { delay: Duration.toMillis(CIRCLE_CHAT_NOTIFICATION_DELAY) },
          },
        ]);
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "finds the existing chat on a replay and only schedules the notification again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        titles.calls.length = 0;
        yield* seedFixtureModel;
        const options = chatOptions(yield* seedThread);

        yield* startChat(options);
        yield* startChat(options);

        const chats = yield* db.memberAgentConversation.count({
          where: { id: options.turn.chatConversationId },
        });
        const userMessages = yield* db.memberAgentConversationUserMessage.count({
          where: { conversationId: options.turn.chatConversationId },
        });

        const scheduled = yield* notifications.getScheduledNotifications;

        expect(chats).toBe(1);
        expect(userMessages).toBe(1);
        expect(Array.map(scheduled, ({ idempotencyKey }) => idempotencyKey)).toEqual([
          options.turn.chatConversationId,
          options.turn.chatConversationId,
        ]);
        yield* Effect.promise(() => vi.waitFor(() => expect(titles.calls).toHaveLength(1)));
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with model unavailable when the member cannot use their latest model",
    () =>
      Effect.gen(function* () {
        const options = chatOptions(yield* seedThread);

        const result = yield* startChat(options).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentRunModelUnavailableError({
              memberId: FABIA_MEMBER_ID,
              reason: "credentials_missing",
            }),
          ),
        );
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with access lost when the member can no longer see the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtureModel;
        const options = chatOptions(yield* seedThread);

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* startChat(options).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversation.count({
            where: { id: options.turn.chatConversationId },
          }),
        ).toBe(0);
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails with access lost in a read-only connected copy",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtureModel;
        const options = chatOptions(yield* seedThread);

        yield* disconnectAllHandsCopy;

        const result = yield* startChat(options).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversation.count({
            where: { id: options.turn.chatConversationId },
          }),
        ).toBe(0);
      }).pipe(withFixtureModels, Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
