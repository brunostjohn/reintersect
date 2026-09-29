import type { ProseViolation } from "#voice/check";
import { Array, Effect, Option } from "effect";
import { generateText } from "#ai";
import {
  createAISummaryTitlePrompt,
  POST_TITLE_PROMPT_VERSION,
} from "#jobs/createAISummaryAndNotify.prompt";
import { countEmoji, proseViolations } from "#voice/check";
import { scrubDashes } from "#voice/scrub";

interface SummaryTitleAttemptOptions {
  readonly model: string;
  readonly titleMarkdown: string;
  readonly contentSummary: string;
  readonly emojiCap: number;
  readonly correction: Option.Option<{
    readonly previousTitle: string;
    readonly violations: ReadonlyArray<ProseViolation>;
  }>;
}

const attemptSummaryTitle = Effect.fn("summarizePost.title.attempt")(function* ({
  model,
  titleMarkdown,
  contentSummary,
  emojiCap,
  correction,
}: SummaryTitleAttemptOptions) {
  const { text } = yield* generateText({
    model,
    prompt: createAISummaryTitlePrompt({ titleMarkdown, contentSummary, correction }),
    observability: {
      spanName: "post_title",
      prompt: { name: "post-title", version: POST_TITLE_PROMPT_VERSION },
      properties: { corrected: Option.isSome(correction) },
    },
  });
  const title = text.trim();

  return { title, violations: proseViolations(title, { emojiCap }) };
});

export interface GenerateSummaryTitleOptions {
  readonly model: string;
  readonly titleMarkdown: string;
  readonly contentSummary: string;
}

export const generateSummaryTitle = Effect.fn("summarizePost.title")(function* ({
  model,
  titleMarkdown,
  contentSummary,
}: GenerateSummaryTitleOptions) {
  const emojiCap = Math.min(countEmoji(titleMarkdown), 1);

  const first = yield* attemptSummaryTitle({
    model,
    titleMarkdown,
    contentSummary,
    emojiCap,
    correction: Option.none(),
  });
  const final = yield* Effect.if(Array.isEmptyReadonlyArray(first.violations), {
    onTrue: () => Effect.succeed(first),
    onFalse: () =>
      attemptSummaryTitle({
        model,
        titleMarkdown,
        contentSummary,
        emojiCap,
        correction: Option.some({ previousTitle: first.title, violations: first.violations }),
      }).pipe(
        Effect.catchTag("GenerateTextError", () =>
          Effect.logWarning("Kept the first summary title after a failed correction").pipe(
            Effect.as(first),
          ),
        ),
      ),
  });

  yield* Effect.annotateCurrentSpan({
    "post_title.corrected": final !== first,
    "post_title.first_violations": Array.join(first.violations, ","),
    "post_title.final_violations": Array.join(final.violations, ","),
  });

  return scrubDashes(final.title);
});
