import type { Prisma } from "@reintersect/database";
import type { AgentMessagesIndexDocument } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { AGENT_MESSAGE_DOCUMENT_ID_PREFIX } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { MESSAGE_ATTACHMENTS_SELECT } from "#ai/messageAttachments";
import { VOICE_MEMO_TEXT_SELECT, voiceMemoStructuringMap } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  messageAssetText,
  messageTitleText,
  postBodyText,
  replyBodyText,
} from "./agentMessageText";
import { assetTextField } from "./assetText";

export const POST_MESSAGE_SELECT = {
  authorId: true,
  content: true,
  createdAt: true,
  id: true,
  team: { select: { id: true, orgId: true } },
  title: true,
  aiGeneratedTitle: true,
} as const;

export const REPLY_MESSAGE_SELECT = {
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  authorId: true,
  content: true,
  createdAt: true,
  id: true,
  post: {
    select: {
      id: true,
      team: { select: { id: true, orgId: true } },
      title: true,
      aiGeneratedTitle: true,
    },
  },
  repliesToId: true,
  voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
} as const;

type PostMessageRow = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof POST_MESSAGE_SELECT;
}>;

type ReplyMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_MESSAGE_SELECT;
}>;

export const postMessageDocumentId = (postId: string) =>
  `${AGENT_MESSAGE_DOCUMENT_ID_PREFIX.post}${postId}`;

export const replyMessageDocumentId = (replyId: string) =>
  `${AGENT_MESSAGE_DOCUMENT_ID_PREFIX.reply}${replyId}`;

interface PostMessageDocumentOptions {
  readonly assetText: string;
  readonly authorMemberId: string;
  readonly circleId: string;
  readonly createdAt: Date;
  readonly documentId: string;
  readonly orgId: string;
  readonly parentReplyId: string | null;
  readonly postId: string;
  readonly text: string;
  readonly title: string;
}

const postMessageDocument = ({
  assetText,
  authorMemberId,
  circleId,
  createdAt,
  documentId,
  orgId,
  parentReplyId,
  postId,
  text,
  title,
}: PostMessageDocumentOptions) =>
  pipe(
    Option.liftPredicate(text, (value) => value.length > 0),
    Option.map(
      (value): AgentMessagesIndexDocument => ({
        id: documentId,
        orgId,
        conversationKind: "post",
        conversationId: postId,
        memberIds: [],
        circleIds: [circleId],
        authorMemberId,
        role: "person",
        text: value,
        createdAt: Math.floor(createdAt.getTime() / 1000),
        title,
        parentReplyId,
        ...assetTextField(assetText),
      }),
    ),
  );

export const buildPostMessageDocument = Effect.fn("meilisearch.buildPostMessageDocument")(
  function* (post: PostMessageRow) {
    const title = yield* messageTitleText({
      title: post.title as JSONContent,
      aiGeneratedTitle: post.aiGeneratedTitle,
    });
    const content = post.content as JSONContent;
    const text = yield* postBodyText(content);

    return postMessageDocument({
      assetText: messageAssetText({ content }),
      authorMemberId: post.authorId,
      circleId: post.team.id,
      createdAt: post.createdAt,
      documentId: postMessageDocumentId(post.id),
      orgId: post.team.orgId,
      parentReplyId: null,
      postId: post.id,
      text,
      title,
    });
  },
);

export const buildReplyMessageDocument = Effect.fn("meilisearch.buildReplyMessageDocument")(
  function* (reply: ReplyMessageRow) {
    const post = Option.fromNullable(reply.post);

    if (Option.isNone(post)) return Option.none<AgentMessagesIndexDocument>();

    const title = yield* messageTitleText({
      title: post.value.title as JSONContent,
      aiGeneratedTitle: post.value.aiGeneratedTitle,
    });
    const content = reply.content as JSONContent;
    const text = yield* replyBodyText(content, {
      voiceMemos: voiceMemoStructuringMap(reply.voiceMemos),
    });

    return postMessageDocument({
      assetText: messageAssetText({ content, attachments: reply.attachments }),
      authorMemberId: reply.authorId,
      circleId: post.value.team.id,
      createdAt: reply.createdAt,
      documentId: replyMessageDocumentId(reply.id),
      orgId: post.value.team.orgId,
      parentReplyId: reply.repliesToId,
      postId: post.value.id,
      text,
      title,
    });
  },
);

export const loadPostMessageDocument = Effect.fn("meilisearch.loadPostMessageDocument")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ select: POST_MESSAGE_SELECT, where: { id: postId } })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(post, {
    onNone: () => Effect.succeedNone,
    onSome: buildPostMessageDocument,
  });
});

export const loadReplyMessageDocument = Effect.fn("meilisearch.loadReplyMessageDocument")(
  function* (replyId: string) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment
      .findUnique({ select: REPLY_MESSAGE_SELECT, where: { id: replyId, ...PUBLISHED_COMMENT } })
      .pipe(Effect.map(Option.fromNullable));

    return yield* Option.match(reply, {
      onNone: () => Effect.succeedNone,
      onSome: buildReplyMessageDocument,
    });
  },
);
