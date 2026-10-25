import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ChatTitleSource } from "#connect/chat/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { actorIdentity } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Order, pipe, String } from "effect";
import {
  TITLE_VOICE_MESSAGE_MAX_CHARS,
  TITLE_VOICE_REPLY_COUNT,
  TITLE_VOICE_REPLY_MAX_CHARS,
  TITLE_VOICE_SAMPLE_COUNT,
} from "#chatImport/constants";
import { boundVoiceSample, clipText } from "#chatImport/titleVoice";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

interface SampleMessage {
  readonly type: TiptapContentType;
  readonly content: JSONContent;
  readonly createdAt: Date;
}

const plainText = (type: TiptapContentType, content: JSONContent) =>
  convertToPlainText(type, content).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
  );

const newestFirst = Order.reverse(
  Order.mapInput(Order.Date, ({ createdAt }: SampleMessage) => createdAt),
);

export interface LoadChatTitleSourceOptions {
  readonly postId: string;
  readonly chatPeerId: string;
  readonly channelName: string;
}

export const loadChatTitleSource = Effect.fn("connect.chat.loadTitleSource")(function* ({
  postId,
  chatPeerId,
  channelName,
}: LoadChatTitleSourceOptions) {
  const db = yield* PrismaService;

  const found = yield* db.teamMessageBoardPost
    .findUnique({
      where: { id: postId },
      select: {
        teamId: true,
        content: true,
        authorId: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        team: { select: { orgId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Option.none<ChatTitleSource>();

  const post = found.value;
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...PUBLISHED_COMMENT, postId, author: { sourcePeerId: chatPeerId } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: TITLE_VOICE_REPLY_COUNT,
    select: { content: true, authorId: true, author: { select: ACTOR_IDENTITY_SELECT } },
  });
  const earlierPosts = yield* db.teamMessageBoardPost.findMany({
    where: { authorId: post.authorId, teamId: post.teamId, id: { not: postId } },
    orderBy: { createdAt: "desc" },
    take: TITLE_VOICE_SAMPLE_COUNT,
    select: { content: true, createdAt: true },
  });
  const earlierReplies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      authorId: post.authorId,
      postId: { not: postId },
      post: { teamId: post.teamId },
    },
    orderBy: { createdAt: "desc" },
    take: TITLE_VOICE_SAMPLE_COUNT,
    select: { content: true, createdAt: true },
  });
  const firstMessage = yield* plainText("posts", post.content);
  const replyTexts = yield* Effect.forEach(replies, (reply) =>
    Effect.map(plainText("comments", reply.content), (text) => ({
      from: actorIdentity(reply.author).name,
      byAuthor: reply.authorId === post.authorId,
      text: clipText(text, TITLE_VOICE_REPLY_MAX_CHARS),
    })),
  );
  const sampled = pipe(
    [
      ...Array.map(earlierPosts, (row): SampleMessage => ({ ...row, type: "posts" })),
      ...Array.map(earlierReplies, (row): SampleMessage => ({ ...row, type: "comments" })),
    ],
    Array.sort(newestFirst),
    Array.take(TITLE_VOICE_SAMPLE_COUNT),
  );
  const sample = yield* Effect.forEach(sampled, ({ type, content }) => plainText(type, content));

  return Option.some<ChatTitleSource>({
    postId,
    teamId: post.teamId,
    orgId: post.team.orgId,
    input: {
      authorName: actorIdentity(post.author).name,
      channelName,
      firstMessage: clipText(firstMessage, TITLE_VOICE_MESSAGE_MAX_CHARS),
      replies: Array.filter(replyTexts, ({ text }) => String.isNonEmpty(text)),
      voiceSample: boundVoiceSample(sample),
    },
  });
});
