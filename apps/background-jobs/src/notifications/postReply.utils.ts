import type { Prisma } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import {
  createPostReplySummaryPrompt,
  POST_REPLY_SUMMARY_PROMPT_VERSION,
} from "#notifications/postReply.prompt";

interface SummarizeRepliesContext {
  post: Prisma.TeamMessageBoardPostGetPayload<{
    include: {
      team: true;
      author: { include: { user: true } };
    };
  }>;
  replies: Array<{ author: { firstName: string }; content: string }>;
  titleMarkdown: string;
  contentMarkdown: string;
}

export const summarizeReplies = Effect.fn("summarizeReplies")(
  function* ({ post, replies, titleMarkdown, contentMarkdown }: SummarizeRepliesContext) {
    if (process.env.IN_PLAYWRIGHT) {
      return replies.map(({ author, content }) => `${author.firstName}: ${content}`).join("; ");
    }

    const model = yield* Config.string("AI_SUMMARY_MODEL");

    const { text } = yield* generateText({
      model,
      prompt: createPostReplySummaryPrompt({
        postAuthorFirstName: post.author.user.firstName ?? "",
        postTitle: titleMarkdown,
        postContent: contentMarkdown,
        teamName: post.team.name,
        replies: replies.map(({ author, content }) => ({
          authorFirstName: author.firstName,
          content,
        })),
      }),
      observability: {
        spanName: "post_reply_copy",
        prompt: { name: "post-reply-summary", version: POST_REPLY_SUMMARY_PROMPT_VERSION },
      },
    });

    return text;
  },
  (effect, { post, replies }) =>
    effect.pipe(
      withAiTrace({
        name: "post_reply_digest",
        sessionId: post.id,
        groups: { organization: post.team.orgId, team: post.team.id },
        properties: {
          feature: "notification_copy",
          notification: "new-post-reply",
          reply_count: replies.length,
          post_id: post.id,
          team_id: post.team.id,
        },
      }),
    ),
);

interface GenerateHeadingAuthors {
  firstName: string;
  id: string;
}

export const generateHeading = (authors: GenerateHeadingAuthors[]) => {
  const uniqueAuthors = authors.filter(
    (author, index, self) => self.findIndex((t) => t.id === author.id) === index,
  );

  if (uniqueAuthors.length === 1) {
    return uniqueAuthors[0].firstName;
  }

  if (uniqueAuthors.length === 2) {
    return `${uniqueAuthors[0].firstName} and ${uniqueAuthors[1].firstName}`;
  }

  if (uniqueAuthors.length === 3) {
    return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors[2].firstName}`;
  }

  return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors.length - 2} ${uniqueAuthors.length - 2 === 1 ? "other" : "others"}`;
};
