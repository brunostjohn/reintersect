import { withAiTrace } from "@reintersect/effect/services";
import { Config, Effect } from "effect";
import { generateText } from "#ai";
import { customEmojiLegendForTexts } from "#emoji/legendForTexts";
import {
  createAISummaryPrompt,
  POST_SUMMARY_PROMPT_VERSION,
} from "#jobs/createAISummaryAndNotify.prompt";
import { generateSummaryTitle } from "#jobs/createAISummaryAndNotify.title";

interface SummarizePostContext {
  readonly orgId: string;
  readonly userId: string;
  readonly teamId: string;
  readonly postId: string;
  readonly authorName: string;
  readonly teamName: string;
  readonly titleMarkdown: string;
  readonly contentMarkdown: string;
}

export const summarizePost = Effect.fn("summarizePost")(
  function* ({
    orgId,
    userId,
    teamId,
    postId,
    authorName,
    teamName,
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
        userName: authorName,
        teamName,
        customEmojiLegend,
      }),
      observability: {
        spanName: "post_summary",
        prompt: { name: "post-summary", version: POST_SUMMARY_PROMPT_VERSION },
      },
    });

    yield* Effect.annotateCurrentSpan({ contentSummaryLength: contentSummary.length });

    const betterTitle = yield* generateSummaryTitle({ model, titleMarkdown, contentSummary });

    yield* Effect.annotateCurrentSpan({ betterTitleLength: betterTitle.length });

    return { contentSummary, betterTitle };
  },
  (effect, { orgId, userId, teamId, postId }) =>
    effect.pipe(
      withAiTrace({
        name: "post_summary_job",
        sessionId: postId,
        distinctId: userId,
        groups: { organization: orgId, team: teamId },
        properties: { feature: "post_summary", post_id: postId, team_id: teamId },
      }),
    ),
);
