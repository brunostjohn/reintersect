import type { ActorIdentitySource } from "@reintersect/effect/utils";
import type { JSONContent } from "@tiptap/core";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import type { ConversationRef } from "./recentActivityConversation";
import type { ChatMessageSummary, CircleSummary, ReplySummary } from "./recentActivityOutput";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getChatMessagePermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { formatActorName } from "./lib";
import {
  circleSelect,
  conversationRefOf,
  conversationSelect,
  snippetOf,
  whenAny,
} from "./recentActivityConversation";

export interface CommentSummary {
  readonly reply: Option.Option<ReplySummary>;
  readonly chatMessage: ChatMessageSummary;
}

interface CommentRow {
  readonly id: string;
  readonly repliesToId: string | null;
  readonly author: ActorIdentitySource;
}

interface CommentSummaryOptions {
  readonly comment: CommentRow;
  readonly circle: CircleSummary;
  readonly conversation: Option.Option<ConversationRef>;
  readonly text: string;
}

const commentSummary = ({
  comment: { id, repliesToId, author },
  circle,
  conversation,
  text,
}: CommentSummaryOptions) => {
  const snippet = snippetOf(text);
  const authorName = formatActorName(author);

  return {
    reply: Option.map(conversation, (post) => ({
      replyId: id,
      parentReplyId: repliesToId,
      snippet,
      authorName,
      url: getReplyPermalink({
        origin: appUrl,
        parentReplyId: repliesToId,
        postId: post.postId,
        replyId: id,
        teamSlug: post.circle.slug,
      }),
      post,
    })),
    chatMessage: {
      messageId: id,
      snippet,
      authorName,
      url: getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId: id }),
      circle,
      conversation: Option.getOrNull(
        Option.map(conversation, ({ postId, title, phase, url }) => ({
          postId,
          title,
          phase,
          url,
        })),
      ),
    },
  };
};

export const loadCommentSummaries = Effect.fn("ai.GetRecentActivity.loadComments")(function* (
  currentUser: ReintersectSearchSubject,
  commentIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const readable = activeCircleWhere(currentUser);
  const comments = yield* whenAny(commentIds, (ids) =>
    db.teamMessageBoardPostComment.findMany({
      where: {
        ...PUBLISHED_COMMENT,
        id: { in: ids },
        OR: [{ post: { team: readable } }, { postId: null, team: readable }],
      },
      select: {
        id: true,
        repliesToId: true,
        content: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        team: circleSelect,
        post: { select: conversationSelect },
      },
    }),
  );

  const voiceMemos = yield* documentVoiceMemoTexts({
    organizationId: currentUser.orgId,
    documents: Array.map(comments, ({ content }) => content as JSONContent),
  });
  const summaries = yield* Effect.forEach(comments, (comment) =>
    Effect.gen(function* () {
      const conversation = yield* Effect.transposeMapOption(
        Option.fromNullable(comment.post),
        conversationRefOf,
      );
      const text = yield* convertToPlainText("comments", comment.content as JSONContent, {
        assetMarkers: true,
        voiceMemos,
      });
      const circle = Option.orElse(
        Option.map(conversation, (post) => post.circle),
        () => Option.fromNullable(comment.team),
      );

      return Option.map(circle, (resolved): [string, CommentSummary] => [
        comment.id,
        commentSummary({ comment, circle: resolved, conversation, text }),
      ]);
    }),
  );

  return HashMap.fromIterable(Array.getSomes(summaries));
});
