import type { Prisma } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import {
  createPostSubReplySummaryPrompt,
  POST_SUB_REPLY_SUMMARY_PROMPT_VERSION,
} from "#notifications/postSubReply.prompt";

interface SummarizeSubRepliesContext {
  post: Prisma.TeamMessageBoardPostGetPayload<{
    include: {
      team: true;
      author: { include: { user: true } };
    };
  }>;
  replies: Array<{ author: { firstName: string }; content: string }>;
  replyAuthorFirstName: string;
  postTitleMarkdown: string;
  replyContentMarkdown: string;
}

export const summarizeSubReplies = Effect.fn("summarizeSubReplies")(
  function* ({
    post,
    replies,
    replyAuthorFirstName,
    postTitleMarkdown,
    replyContentMarkdown,
  }: SummarizeSubRepliesContext) {
    if (process.env.IN_PLAYWRIGHT) {
      return replies.map(({ author, content }) => `${author.firstName}: ${content}`).join("; ");
    }

    const model = yield* Config.string("AI_SUMMARY_MODEL");

    const { text } = yield* generateText({
      model,
      prompt: createPostSubReplySummaryPrompt({
        replyAuthorFirstName: replyAuthorFirstName,
        postTitle: postTitleMarkdown,
        replyContent: replyContentMarkdown,
        teamName: post.team.name,
        replies: replies.map(({ author, content }) => ({
          authorFirstName: author.firstName,
          content,
        })),
      }),
      observability: {
        spanName: "post_sub_reply_copy",
        prompt: {
          name: "post-sub-reply-summary",
          version: POST_SUB_REPLY_SUMMARY_PROMPT_VERSION,
        },
      },
    });

    return text;
  },
  (effect, { post, replies }) =>
    effect.pipe(
      withAiTrace({
        name: "post_sub_reply_digest",
        sessionId: post.id,
        groups: { organization: post.team.orgId, team: post.team.id },
        properties: {
          feature: "notification_copy",
          notification: "new-post-subreply",
          reply_count: replies.length,
          post_id: post.id,
          team_id: post.team.id,
        },
      }),
    ),
);
