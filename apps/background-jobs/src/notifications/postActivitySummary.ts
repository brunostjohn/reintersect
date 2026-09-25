import type { ACTOR_IDENTITY_SELECT, Prisma } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { Array, Config, Effect } from "effect";
import { generateText } from "#ai";
import { customEmojiLegendForTexts } from "#emoji/legendForTexts";
import {
  createPostActivitySummaryPrompt,
  POST_ACTIVITY_SUMMARY_PROMPT_VERSION,
} from "#notifications/postActivitySummary.prompt";

interface SummarizeRepliesContext {
  post: Prisma.TeamMessageBoardPostGetPayload<{
    include: {
      team: true;
      author: { select: typeof ACTOR_IDENTITY_SELECT };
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

    const customEmojiLegend = yield* customEmojiLegendForTexts({
      orgId: post.team.orgId,
      texts: [titleMarkdown, contentMarkdown, ...replies.map(({ content }) => content)],
    });
    const { text } = yield* generateText({
      model,
      prompt: createPostActivitySummaryPrompt({
        postAuthorFirstName: actorIdentity(post.author).firstName,
        postTitle: titleMarkdown,
        postContent: contentMarkdown,
        teamName: post.team.name,
        replies: replies.map(({ author, content }) => ({
          authorFirstName: author.firstName,
          content,
        })),
        customEmojiLegend,
      }),
      observability: {
        spanName: "post_activity_copy",
        prompt: { name: "post-activity-summary", version: POST_ACTIVITY_SUMMARY_PROMPT_VERSION },
      },
    });

    return text;
  },
  (effect, { post, replies }) =>
    effect.pipe(
      withAiTrace({
        name: "post_activity_digest",
        sessionId: post.id,
        groups: { organization: post.team.orgId, team: post.team.id },
        properties: {
          feature: "notification_copy",
          notification: "new-post-activity",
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
  const uniqueAuthors = Array.dedupeWith(authors, (author, other) => author.id === other.id);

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
