import type { Prisma } from "@reintersect/database";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "#jobs/createAISummaryAndNotify.prompt";

interface SummarizePostContext {
  orgId: string;
  userId: string;
  teamId: string;
  post: Prisma.TeamMessageBoardPostGetPayload<{
    include: {
      author: { include: { user: true } };
      team: true;
    };
  }>;
  titleMarkdown: string;
  contentMarkdown: string;
}

export const summarizePost = Effect.fn("summarizePost")(function* ({
  orgId,
  userId,
  teamId,
  post,
  titleMarkdown,
  contentMarkdown,
}: SummarizePostContext) {
  if (process.env.IN_PLAYWRIGHT) {
    return { contentSummary: contentMarkdown, betterTitle: titleMarkdown };
  }

  const model = yield* Config.string("AI_SUMMARY_MODEL");

  yield* Effect.annotateCurrentSpan({ model, orgId, userId, teamId });

  const { text: contentSummary } = yield* generateText({
    model,
    prompt: createAISummaryPrompt(contentMarkdown, titleMarkdown, {
      userName: post.author.user.name,
      teamName: post.team.name,
    }),
  });

  yield* Effect.annotateCurrentSpan({ contentSummaryLength: contentSummary.length });

  const { text: betterTitle } = yield* generateText({
    model,
    prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
  });

  yield* Effect.annotateCurrentSpan({ betterTitleLength: betterTitle.length });

  return { contentSummary, betterTitle };
});
