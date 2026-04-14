import type { Prisma } from "@reintersect/database";
import { Config, Effect } from "effect";
import { generateText, getModel } from "@/ai";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "@/jobs/createAISummaryAndNotify.prompt";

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

  const summaryModel = yield* Config.string("AI_SUMMARY_MODEL");
  const model = getModel(summaryModel, {
    orgId,
    userId,
    teamId,
    properties: { action: "create_ai_summary" },
  });

  yield* Effect.annotateCurrentSpan({ model });

  const { text: contentSummary } = yield* generateText({
    model,
    prompt: createAISummaryPrompt(contentMarkdown, titleMarkdown, {
      userName: post.author.user.name,
      teamName: post.team.name,
    }),
    experimental_telemetry: {
      isEnabled: true,
      functionId: "create-ai-summary-and-notify.content-summary",
      recordInputs: true,
      recordOutputs: true,
    },
  });

  yield* Effect.annotateCurrentSpan({ contentSummary });
  yield* Effect.logTrace({ contentSummary }, "Generated content summary");

  const { text: betterTitle } = yield* generateText({
    model,
    prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
    experimental_telemetry: {
      isEnabled: true,
      functionId: "create-ai-summary-and-notify.better-title",
      recordInputs: true,
      recordOutputs: true,
    },
  });

  yield* Effect.annotateCurrentSpan({ betterTitle });
  yield* Effect.logTrace({ betterTitle }, "Generated better title");

  return { contentSummary, betterTitle };
});
