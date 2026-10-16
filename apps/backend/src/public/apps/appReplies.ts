import type { ReintersectDocument } from "@reintersect/api";
import type {
  ReintersectAppCreateReplyPayloadSchema,
  ReintersectAppInstallPrincipal,
} from "@reintersect/api/apps";
import type { JSONContent } from "@tiptap/core";
import type {
  AppBoardReplyTarget,
  AppChatMessageTarget,
  AppendedAppReply,
  AppReplyInstall,
  AppReplyTarget,
  AppReplyTargetRequest,
} from "./types";
import { ReintersectDocumentSchema } from "@reintersect/api";
import { ReintersectAppReplySchema } from "@reintersect/api/apps";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { normalizeDocumentEmojis } from "@reintersect/tiptap/server";
import { Effect, Match, Option, Schema } from "effect";
import {
  scheduleBindPostLinks,
  scheduleBindPostResources,
  schedulePostMemoryExtraction,
} from "#agentMemorySync";
import { appInstallActor } from "#apps/install/actor";
import { holdsReferences, scheduleChatMessageReferences } from "#circleChat/messageReferences";
import { scheduleMessageReferenceContexts } from "#circleChat/referenceContexts";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { scheduleCommentSync } from "#meilisearchSync";
import { getMentionNotificationRecipientIds } from "#mentions";
import { prepareAppReplyDocument } from "#public/documents";
import { toReintersectAuthor } from "#public/dto";
import { internalError } from "#public/errors";
import { resolveAppReplyTarget } from "./replyTarget";
import { appendAppReply } from "./replyWriter";
import { requireAppScope } from "./scopes";

const NOTIFICATION_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export interface AnnounceAppReplyOptions {
  readonly reply: AppendedAppReply;
  readonly target: AppReplyTarget;
  readonly actorId: string;
  readonly content: JSONContent;
}

const announceBoardReply = Effect.fn("appReplies.announceBoard")(function* (
  { reply }: AnnounceAppReplyOptions,
  target: AppBoardReplyTarget,
) {
  const quietly = (label: string) =>
    logAndIgnoreFailure({ label, context: { replyId: reply.commentId } });

  yield* scheduleBindPostResources(target.postId).pipe(
    quietly("Binding app reply resources failed"),
  );
  yield* scheduleBindPostLinks({ postId: target.postId, trigger: "reply" }).pipe(
    quietly("Binding app reply links failed"),
  );
});

const announceChatMessage = Effect.fn("appReplies.announceChat")(function* (
  { reply, content }: AnnounceAppReplyOptions,
  target: AppChatMessageTarget,
) {
  const quietly = (label: string) =>
    logAndIgnoreFailure({ label, context: { messageId: reply.commentId } });
  const messageId = reply.commentId;
  const filedPostId = Option.fromNullable(target.postId);

  yield* scheduleCircleChatStructuring({
    teamId: target.teamId,
    unfiledMessageIds: Option.isNone(filedPostId) ? [messageId] : [],
    filedMessageIds: Option.isSome(filedPostId) ? [messageId] : [],
    conversationIds: Option.toArray(filedPostId),
    activity: { id: reply.eventId, occurredAt: reply.createdAt.getTime() },
  });
  yield* Option.match(filedPostId, {
    onNone: () =>
      scheduleChatMessageReferences(messageId).pipe(Effect.when(() => holdsReferences(content))),
    onSome: (postId) =>
      Effect.all(
        [
          schedulePostMemoryExtraction(postId),
          scheduleBindPostResources(postId),
          scheduleBindPostLinks({ postId, trigger: "reply" }),
        ],
        { discard: true },
      ),
  }).pipe(quietly("Binding app chat message references failed"));
  yield* scheduleMessageReferenceContexts({ content, messageId, postId: target.postId });
});

export const announceAppReply = Effect.fn("appReplies.announce")(function* (
  options: AnnounceAppReplyOptions,
) {
  const schedule = yield* BackgroundJobs;

  const { reply, target, actorId, content } = options;
  const quietly = (label: string) =>
    logAndIgnoreFailure({ label, context: { replyId: reply.commentId } });
  const repliesToId = Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      board: ({ parent }) => Option.getOrUndefined(Option.map(parent, ({ id }) => id)),
      chat: () => undefined,
    }),
  );

  yield* scheduleCommentSync(reply.commentId).pipe(quietly("Indexing an app reply failed"));
  yield* schedule("create-comment-notifications", {
    payload: {
      actorId,
      commentId: reply.commentId,
      mentionedMemberIds: getMentionNotificationRecipientIds(content),
      repliesToId,
    },
    idempotencyKey: reply.commentId,
    ...NOTIFICATION_RETRY,
  }).pipe(quietly("Scheduling app reply notifications failed"));
  yield* Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      board: (board) => announceBoardReply(options, board),
      chat: (chat) => announceChatMessage(options, chat),
    }),
  );
});

export interface PostAppReplyOptions {
  readonly install: AppReplyInstall;
  readonly to: AppReplyTargetRequest;
  readonly content: ReintersectDocument;
}

export const postAppReply = Effect.fn("appReplies.post")(function* ({
  install,
  to,
  content,
}: PostAppReplyOptions) {
  const target = yield* resolveAppReplyTarget(install, to);
  const prepared = yield* prepareAppReplyDocument(content, install);
  const document = yield* Schema.decodeUnknown(JsonContentSchema)(prepared.document).pipe(
    Effect.orDie,
  );
  const actor = yield* appInstallActor(install.installId);
  const reply = yield* appendAppReply({
    target,
    actorId: actor.id,
    content: document,
    claimBlockId: Option.none(),
  }).pipe(
    Effect.catchTags({
      IntegrationBlockNotFoundError: () => internalError("The reply could not be saved."),
    }),
  );

  yield* announceAppReply({ reply, target, actorId: actor.id, content: document });

  return { ...reply, target };
});

const loadAppReply = Effect.fn("appReplies.load")(function* (replyId: string) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: replyId },
    include: { author: { select: ACTOR_IDENTITY_SELECT }, post: { select: { teamId: true } } },
  });
  const placed = yield* Option.fromNullable(row).pipe(
    Option.flatMap((found) =>
      Option.map(Option.fromNullable(found.teamId ?? found.post?.teamId), (circleId) => ({
        ...found,
        circleId,
      })),
    ),
    Effect.orElseFail(() => internalError("The reply could not be read back.")),
  );
  const author = yield* toReintersectAuthor(placed.author);
  const content = yield* Schema.decodeUnknown(ReintersectDocumentSchema)(placed.content).pipe(
    Effect.map(normalizeDocumentEmojis),
    Effect.orElseFail(() => internalError("A stored document is malformed.")),
  );

  return yield* Schema.decodeUnknown(ReintersectAppReplySchema)({
    id: placed.id,
    circleId: placed.circleId,
    conversationId: placed.postId,
    parentReplyId: placed.repliesToId ?? placed.replyToMessageId,
    content,
    author,
    createdAt: placed.createdAt.toISOString(),
    updatedAt: placed.updatedAt.toISOString(),
  }).pipe(Effect.orElseFail(() => internalError("The response is malformed.")));
});

export interface CreateAppReplyOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppCreateReplyPayloadSchema.Type;
}

export const createAppReply = Effect.fn("appReplies.create")(function* ({
  principal,
  payload,
}: CreateAppReplyOptions) {
  yield* requireAppScope(principal, "replies:write");

  const reply = yield* postAppReply({ install: principal, to: payload, content: payload.content });

  return yield* loadAppReply(reply.commentId);
});
