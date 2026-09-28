import type { TitleCorrection, TitleVoiceInput } from "#slackImport/types";
import { Array, Config, Effect, Option, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  SLACK_IMPORT_TITLE_DEFAULT_MODEL,
  SLACK_IMPORT_TITLE_MAX_OUTPUT_TOKENS,
  SLACK_IMPORT_TITLE_TIMEOUT,
} from "#slackImport/constants";
import {
  createTitleVoicePrompt,
  SLACK_IMPORT_TITLE_PROMPT_VERSION,
  TitleVoiceSchema,
} from "#slackImport/titleVoice";
import { normalizeVoiceTitle, titleViolations } from "#slackImport/titleVoiceCheck";

const titleModel = Config.string("AI_SLACK_IMPORT_TITLE_MODEL").pipe(
  Config.withDefault(SLACK_IMPORT_TITLE_DEFAULT_MODEL),
);

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

export const voiceTitlesActive = inPlaywright.pipe(
  Effect.map((playwright) => !playwright),
  Effect.orDie,
);

const withTitleRetry = withModelRetry({
  timeout: SLACK_IMPORT_TITLE_TIMEOUT,
  schedule: makeModelRetrySchedule({
    base: "1 second",
    delayCap: "8 seconds",
    totalBudget: "30 seconds",
  }),
});

export class SlackImportTitleError extends Schema.TaggedError<SlackImportTitleError>()(
  "SlackImportTitleError",
  { postId: Schema.String, message: Schema.String },
) {}

interface TitleAttemptOptions {
  readonly model: string;
  readonly postId: string;
  readonly input: TitleVoiceInput;
  readonly correction: Option.Option<TitleCorrection>;
}

const attemptTitle = Effect.fn("slackImport.voiceTitle.attempt")(function* ({
  model,
  postId,
  input,
  correction,
}: TitleAttemptOptions) {
  const response = yield* generateObject({
    model,
    prompt: createTitleVoicePrompt(input, correction),
    schema: TitleVoiceSchema,
    reasoningEffort: "minimal",
    maxOutputTokens: SLACK_IMPORT_TITLE_MAX_OUTPUT_TOKENS,
    observability: {
      spanName: "slack_import_title",
      prompt: { name: "slack_import_title", version: SLACK_IMPORT_TITLE_PROMPT_VERSION },
      properties: { post_id: postId, corrected: Option.isSome(correction) },
    },
  }).pipe(
    withTitleRetry,
    Effect.mapError(
      () => new SlackImportTitleError({ postId, message: "Could not generate the title" }),
    ),
  );
  const title = normalizeVoiceTitle(response.value.title);

  return { title, violations: titleViolations(title, input) };
});

export interface GenerateVoiceTitleOptions {
  readonly postId: string;
  readonly input: TitleVoiceInput;
}

export const generateVoiceTitle = Effect.fn("slackImport.generateVoiceTitle")(function* ({
  postId,
  input,
}: GenerateVoiceTitleOptions) {
  const model = yield* Effect.orDie(titleModel);

  const first = yield* attemptTitle({ model, postId, input, correction: Option.none() });
  const final = yield* Effect.if(Array.isEmptyReadonlyArray(first.violations), {
    onTrue: () => Effect.succeed(first),
    onFalse: () =>
      attemptTitle({
        model,
        postId,
        input,
        correction: Option.some({ previousTitle: first.title, violations: first.violations }),
      }),
  });
  const attempts = final === first ? 1 : 2;

  yield* Effect.annotateCurrentSpan({
    "slack_import.title.model": model,
    "slack_import.title.attempts": attempts,
    "slack_import.title.first_violations": Array.join(first.violations, ","),
    "slack_import.title.final_violations": Array.join(final.violations, ","),
  });

  return {
    model,
    attempts,
    firstViolations: first.violations,
    violations: final.violations,
    candidate: final.title,
    title: Option.liftPredicate(final.title, () => Array.isEmptyReadonlyArray(final.violations)),
  };
});
