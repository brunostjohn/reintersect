import type { ACTOR_IDENTITY_SELECT, Prisma } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import { customEmojiLegendForTexts } from "#emoji/legendForTexts";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
  POST_SUMMARY_PROMPT_VERSION,
  POST_TITLE_PROMPT_VERSION,
} from "#jobs/createAISummaryAndNotify.prompt";

interface SummarizePostContext {
  orgId: string;
  userId: string;
  teamId: string;
  post: Prisma.TeamMessageBoardPostGetPayload<{
    include: {
      author: { select: typeof ACTOR_IDENTITY_SELECT };
      team: true;
    };
  }>;
  titleMarkdown: string;
  contentMarkdown: string;
}

export const summarizePost = Effect.fn("summarizePost")(
  function* ({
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

    const customEmojiLegend = yield* customEmojiLegendForTexts({
      orgId,
      texts: [titleMarkdown, contentMarkdown],
    });
    const { text: contentSummary } = yield* generateText({
      model,
      prompt: createAISummaryPrompt(contentMarkdown, titleMarkdown, {
        userName: actorIdentity(post.author).name,
        teamName: post.team.name,
        customEmojiLegend,
      }),
      observability: {
        spanName: "post_summary",
        prompt: { name: "post-summary", version: POST_SUMMARY_PROMPT_VERSION },
      },
    });

    yield* Effect.annotateCurrentSpan({ contentSummaryLength: contentSummary.length });

    const { text: betterTitle } = yield* generateText({
      model,
      prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
      observability: {
        spanName: "post_title",
        prompt: { name: "post-title", version: POST_TITLE_PROMPT_VERSION },
      },
    });

    yield* Effect.annotateCurrentSpan({ betterTitleLength: betterTitle.length });

    return { contentSummary, betterTitle };
  },
  (effect, { orgId, userId, teamId, post }) =>
    effect.pipe(
      withAiTrace({
        name: "post_summary_job",
        sessionId: post.id,
        distinctId: userId,
        groups: { organization: orgId, team: teamId },
        properties: { feature: "post_summary", post_id: post.id, team_id: teamId },
      }),
    ),
);
