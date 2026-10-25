import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { withoutTypographicDashes } from "@reintersect/effect/schema";
import { CredentialOwner, validateModelSelection } from "@reintersect/effect/services";
import { chatConversationTitle, circleAgentMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { createTitle } from "#ai/createTitle";
import { requestPromptDocument, scrubMarkdownDashes } from "#circleAgent/chatContent";
import { loadChatRequest, requestAttachmentIds } from "#circleAgent/chatRequest";
import {
  AgentRunModelUnavailableError,
  AgentWriteAccessLostError,
  type AgentWriteMember,
  type StartCircleChatOptions,
} from "#circleAgent/writeTypes";
import { Notifications } from "#exports/services/notifications";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { initiationModel } from "#memory/initiations/model";
import { skipSeededConversationEvents } from "#memory/seededCursor";

export const CIRCLE_CHAT_NOTIFICATION_DELAY = Duration.seconds(20);

const chatModel = Effect.fn("circleAgent.chatModel")(function* ({
  memberId,
  orgId,
  userId,
}: AgentWriteMember) {
  const found = yield* initiationModel({ memberId, organizationId: orgId, userId });
  const model = yield* Option.match(found, {
    onNone: () => Effect.fail(new AgentRunModelUnavailableError({ memberId, reason: "no_model" })),
    onSome: Effect.succeed,
  });
  const validated = yield* validateModelSelection({
    ...model,
    owner: CredentialOwner.User({ userId }),
  }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "credentials_missing" }),
      ModelNotAvailableError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "model_not_available" }),
      ReasoningEffortUnsupportedError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "reasoning_effort_unsupported" }),
    }),
  );

  return {
    ...model,
    reasoningEffort: validated.reasoningEffortToUse,
    cheapModel: validated.cheapModel,
  };
});

interface ThreadRepliersOptions {
  readonly postId: string;
  readonly threadRootId: string;
}

const threadReplierIds = Effect.fn("circleAgent.threadReplierIds")(function* ({
  postId,
  threadRootId,
}: ThreadRepliersOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId,
      OR: [{ id: threadRootId }, { repliesToId: threadRootId }],
      author: { kind: "member" },
    },
    distinct: ["authorId"],
    select: { author: { select: { memberId: true } } },
  });

  return Array.filterMap(rows, ({ author }) => Option.fromNullable(author.memberId));
});

interface RetitleChatOptions {
  readonly chatId: string;
  readonly userId: string;
  readonly modelProvider: ModelProvider;
  readonly cheapModel: ModelDetails;
  readonly request: string;
}

const retitleChat = ({ chatId, userId, modelProvider, cheapModel, request }: RetitleChatOptions) =>
  createTitle({
    modelProvider,
    cheapModel,
    userId,
    chatId,
    uiMessages: [{ id: chatId, role: "user", parts: [{ type: "text", text: request }] }],
    transform: withoutTypographicDashes,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Kept the placeholder title on a circle chat", { cause, chatId }),
    ),
    Effect.withSpan("circleAgent.retitleChat", {
      attributes: { "gen_ai.conversation.id": chatId },
    }),
  );

interface CreateChatOptions extends StartCircleChatOptions {
  readonly content: Option.Option<JSONContent>;
  readonly plainRequest: string;
}

const createChat = Effect.fn("circleAgent.createChat")(function* ({
  turn,
  member,
  threadRootId,
  brief,
  request,
  answer,
  content,
  plainRequest,
}: CreateChatOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  const lost = new AgentWriteAccessLostError({ postId: turn.postId, memberId: member.memberId });
  const model = yield* chatModel(member);
  const post = yield* db.teamMessageBoardPost
    .findUnique({
      where: { id: turn.postId },
      select: { title: true, aiGeneratedTitle: true, teamId: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(Option.match({ onNone: () => Effect.fail(lost), onSome: Effect.succeed })),
    );
  const [participantMemberIds, attachmentIds] = yield* Effect.all([
    threadReplierIds({ postId: turn.postId, threadRootId }),
    requestAttachmentIds({ content, memberId: member.memberId }),
  ]);
  const requestContent = yield* requestPromptDocument({ content, text: request });
  const createdAt = yield* Clock.currentTimeMillis;
  const answerEventId = createUlid(createdAt + 1);

  yield* zero
    .runMutator(circleAgentMutators.startChat, {
      args: {
        id: turn.chatConversationId,
        postId: turn.postId,
        threadRootId,
        circleId: post.teamId,
        title: chatConversationTitle(post.title as JSONContent, post.aiGeneratedTitle),
        modelProvider: model.modelProvider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort ?? null,
        participantMemberIds,
        brief,
        request: { messageId: createId(), eventId: createUlid(createdAt), content: requestContent },
        attachmentIds,
        answer: {
          messageId: createId(),
          eventId: answerEventId,
          text: scrubMarkdownDashes(answer),
        },
        systemEventId: createId(),
        createdAt,
      },
      ctx: member,
    })
    .pipe(
      Effect.catchTags({
        NoSuchElementException: () => Effect.fail(lost),
        ConnectCircleReadOnlyError: () => Effect.fail(lost),
      }),
    );
  yield* skipSeededConversationEvents({
    conversationId: turn.chatConversationId,
    throughEventId: answerEventId,
    extractedAt: new Date(createdAt),
  });

  yield* Effect.forkDaemon(
    retitleChat({
      chatId: turn.chatConversationId,
      userId: member.userId,
      modelProvider: model.modelProvider,
      cheapModel: model.cheapModel,
      request: plainRequest,
    }),
  );
});

export const startCircleChat = Effect.fn("circleAgent.startCircleChat")(function* (
  options: StartCircleChatOptions,
) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;

  const conversationId = options.turn.chatConversationId;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": options.turn.postId,
    "gen_ai.conversation.id": conversationId,
  });

  const existing = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.annotateCurrentSpan({ "circle_agent.chat_existed": Option.isSome(existing) });

  const { content, plainText } = yield* loadChatRequest({
    sourceReplyId: options.turn.sourceReplyId,
    fallback: options.request,
  });

  yield* createChat({ ...options, content, plainRequest: plainText }).pipe(
    Effect.when(() => Option.isNone(existing)),
  );
  yield* notify("agent-conversation-initiated", {
    payload: { conversationId, body: plainText, reason: "circleThread" },
    idempotencyKey: conversationId,
    delay: Duration.toMillis(CIRCLE_CHAT_NOTIFICATION_DELAY),
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to queue the circle chat notification", { cause, conversationId }),
    ),
  );
});
