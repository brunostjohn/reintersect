import type { Prisma } from "@reintersect/database";
import { Config, Effect } from "effect";
import { generateText, getModel } from "@/ai";
import { createPostReplySummaryPrompt } from "@/notifications/postReply.prompt";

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

export const summarizeReplies = Effect.fn("summarizeReplies")(function* ({
  post,
  replies,
  titleMarkdown,
  contentMarkdown,
}: SummarizeRepliesContext) {
  if (process.env.IN_PLAYWRIGHT) {
    return replies.map(({ author, content }) => `${author.firstName}: ${content}`).join("; ");
  }

  const summaryModel = yield* Config.string("AI_SUMMARY_MODEL");
  const model = getModel(summaryModel, {
    orgId: post.team.orgId,
    teamId: post.team.id,
    userId: post.author.id,
    properties: { action: "create_post_reply_summary" },
  });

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
    experimental_telemetry: {
      isEnabled: true,
      functionId: "post-reply.summary",
      recordInputs: true,
      recordOutputs: true,
    },
  });

  return text;
});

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
