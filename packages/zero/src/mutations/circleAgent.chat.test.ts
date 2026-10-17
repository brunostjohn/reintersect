import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  CIRCLE_THREAD_SYSTEM_EVENT_KIND,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Effect, Exit, Order, pipe } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runMutator,
  runTransaction,
  validParagraphContent,
} from "#__test__/index";
import { circleAgentMutators } from "#mutations/index";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedThreadRoot = Effect.fn("test.seedThreadRoot")(function* (postId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId: FABIA_MEMBER_ID, content: validParagraphContent },
  });

  return reply.id;
});

const seedCommentImage = Effect.fn("test.seedCommentImage")(function* (commentId: string) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload.create({
    data: {
      id: createId(),
      fileName: "rollback.png",
      mimeType: "image/png",
      fileSize: 1,
      memberId: FABIA_MEMBER_ID,
      uploadLocation: "Comment",
      locationId: commentId,
      bucket: "attachments",
      objectUrl: `comments/${commentId}/rollback.png`,
      status: "Uploaded",
    },
  });

  return file.id;
});

interface StartChatArgsOptions {
  readonly threadRootId: string;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly circleId?: string;
  readonly attachmentIds?: ReadonlyArray<string>;
}

const startChatArgs = ({
  threadRootId,
  participantMemberIds,
  circleId = ALL_HANDS_TEAM_ID,
  attachmentIds = [],
}: StartChatArgsOptions) => {
  const createdAt = Date.now();

  return {
    id: createId(),
    postId: ALL_HANDS_DISCUSSION_POST_ID,
    threadRootId,
    circleId,
    title: "Billing migration rollout",
    modelProvider: "AnthropicClaudeCode" as const,
    modelId: "claude-opus-4-5",
    reasoningEffort: "medium" as const,
    participantMemberIds,
    brief: "Maya and Tom are picking the EU freeze window.",
    request: {
      messageId: createId(),
      eventId: createUlid(createdAt - 10_000),
      content: validParagraphContent,
    },
    attachmentIds,
    answer: { messageId: createId(), eventId: createUlid(createdAt), text: "Here is the plan." },
    systemEventId: createId(),
    createdAt,
  };
};

const chatRows = Effect.fn("test.chatRows")(function* (conversationId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: {
      state: true,
      participants: true,
      sharedWithCircles: true,
      events: {
        where: { parentId: null },
        orderBy: { sortPath: "asc" },
        include: {
          systemEvent: true,
          userMessage: true,
          assistantMessage: { include: { segments: { orderBy: { anchor: "asc" } } } },
          children: { orderBy: { sortPath: "asc" } },
        },
      },
    },
  });
});

describe("[zero.client] circleAgent.startChat", () => {
  it.effect(
    "opens a circle shared chat holding the brief, the request, and the answer in order",
    Effect.fn(
      function* () {
        const threadRootId = yield* seedThreadRoot(ALL_HANDS_DISCUSSION_POST_ID);
        const args = startChatArgs({
          threadRootId,
          participantMemberIds: [
            BRUNO_MEMBER_ID,
            FABIA_MEMBER_ID,
            AUSTIN_MEMBER_ID,
            BRUNO_MEMBER_ID,
          ],
        });

        const result = yield* runTransaction(
          circleAgentMutators.startChat.effect({ args, ctx: fabia }),
        );

        expect(result).toStrictEqual({ created: true });

        const chat = yield* chatRows(args.id);

        expect(chat).toMatchObject({
          memberId: FABIA_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          purpose: "chat",
          title: args.title,
          initiatedFromPostId: ALL_HANDS_DISCUSSION_POST_ID,
          initiatedFromReplyId: threadRootId,
          modelProvider: "AnthropicClaudeCode",
          modelId: "claude-opus-4-5",
          reasoningEffort: "medium",
          hasMultipleParticipants: true,
          lastRespondedById: FABIA_MEMBER_ID,
          lastRespondedAt: new Date(args.createdAt),
          state: {
            eventCount: 3,
            messageCount: 2,
            hasError: false,
            generationRequestedAt: null,
            ongoingStreamId: null,
          },
        });
        expect(
          chat.sharedWithCircles.map(({ teamId, permission, grantedById }) => ({
            teamId,
            permission,
            grantedById,
          })),
        ).toStrictEqual([
          { teamId: ALL_HANDS_TEAM_ID, permission: "readWrite", grantedById: FABIA_MEMBER_ID },
        ]);
        expect(chat.participants.map(({ memberId }) => memberId).sort()).toStrictEqual(
          [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );

        const [brief, request, answer] = chat.events;
        const sortPaths = Array.map(chat.events, ({ sortPath }) => sortPath);

        expect(chat.events).toHaveLength(3);
        expect(sortPaths).toStrictEqual(pipe(sortPaths, Array.dedupe, Array.sort(Order.string)));
        expect(brief?.systemEvent).toMatchObject({
          id: args.systemEventId,
          kind: CIRCLE_THREAD_SYSTEM_EVENT_KIND,
          data: { summary: args.brief },
        });
        expect(request?.id).toBe(args.request.eventId);
        expect(request?.userMessage).toMatchObject({
          id: args.request.messageId,
          authorId: FABIA_MEMBER_ID,
          content: validParagraphContent,
        });
        expect(answer?.id).toBe(args.answer.eventId);
        expect(answer?.assistantMessage).toMatchObject({
          id: args.answer.messageId,
          triggeredById: FABIA_MEMBER_ID,
          modelId: "claude-opus-4-5",
          message: { id: args.answer.messageId, role: "assistant", parts: [] },
          schemaVersion: 2,
          persistedParts: 1,
          completedAt: new Date(args.createdAt),
        });
        expect(
          answer?.assistantMessage?.segments.map(({ kind, anchor, part }) => ({
            kind,
            anchor,
            part,
          })),
        ).toStrictEqual([
          {
            kind: "text",
            anchor: 0,
            part: { type: "text", text: args.answer.text, state: "done" },
          },
          { kind: "footer", anchor: TRANSCRIPT_FOOTER_ANCHOR, part: null },
        ]);
        expect(answer?.children.map(({ assistantSegmentId }) => assistantSegmentId)).toStrictEqual(
          answer?.assistantMessage?.segments.map(({ id }) => id),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "attaches the request's files to the seeded message in order",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const threadRootId = yield* seedThreadRoot(ALL_HANDS_DISCUSSION_POST_ID);
        const first = yield* seedCommentImage(threadRootId);
        const second = yield* seedCommentImage(threadRootId);
        const args = startChatArgs({
          threadRootId,
          participantMemberIds: [],
          attachmentIds: [first, second],
        });

        yield* runMutator(circleAgentMutators.startChat, { args, ctx: fabia });

        const attachments = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: args.request.messageId },
          orderBy: { position: "asc" },
        });

        expect(
          Array.map(attachments, ({ fileUploadId, position, assistantMessageId }) => ({
            fileUploadId,
            position,
            assistantMessageId,
          })),
        ).toStrictEqual([
          { fileUploadId: first, position: 0, assistantMessageId: null },
          { fileUploadId: second, position: 1, assistantMessageId: null },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves out repliers who aren't active members of the circle",
    Effect.fn(
      function* () {
        const threadRootId = yield* seedThreadRoot(ALL_HANDS_DISCUSSION_POST_ID);
        const args = startChatArgs({ threadRootId, participantMemberIds: [BRUNO_RE_MEMBER_ID] });

        yield* runMutator(circleAgentMutators.startChat, { args, ctx: fabia });

        const chat = yield* chatRows(args.id);

        expect(chat.participants.map(({ memberId }) => memberId)).toStrictEqual([FABIA_MEMBER_ID]);
        expect(chat.hasMultipleParticipants).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns the existing chat on a replay without writing again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const threadRootId = yield* seedThreadRoot(ALL_HANDS_DISCUSSION_POST_ID);
        const args = startChatArgs({ threadRootId, participantMemberIds: [] });

        const results = yield* Effect.forEach([args, { ...args, title: "Retitled" }], (attempt) =>
          runTransaction(circleAgentMutators.startChat.effect({ args: attempt, ctx: fabia })),
        );

        expect(results).toStrictEqual([{ created: true }, { created: false }]);

        const chat = yield* chatRows(args.id);

        expect(chat.title).toBe(args.title);
        expect(chat.events).toHaveLength(3);
        expect(chat.participants).toHaveLength(1);
        expect(
          yield* db.sharedCircleToMemberAgentConversation.count({
            where: { conversationId: args.id },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle that doesn't own the post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const threadRootId = yield* seedThreadRoot(ALL_HANDS_DISCUSSION_POST_ID);
        const args = startChatArgs({
          threadRootId,
          participantMemberIds: [],
          circleId: "not-the-post-circle",
        });

        const result = yield* runMutator(circleAgentMutators.startChat, { args, ctx: fabia }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.memberAgentConversation.count({ where: { id: args.id } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a thread root from another post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const threadRootId = yield* seedThreadRoot(testPostId(0));
        const args = startChatArgs({ threadRootId, participantMemberIds: [] });

        const result = yield* runMutator(circleAgentMutators.startChat, { args, ctx: fabia }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.memberAgentConversation.count({ where: { id: args.id } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
