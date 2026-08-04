import type { Prisma } from "@reintersect/database";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import { createPostSubReplySummaryPrompt } from "#notifications/postSubReply.prompt";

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

export const summarizeSubReplies = Effect.fn("summarizeSubReplies")(function* ({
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
  });

  return text;
});
