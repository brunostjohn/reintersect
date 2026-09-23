import { Prompt } from "@effect/ai";
import { Config, Effect, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";

const captionModel = Config.string("AI_ASSET_CAPTION_MODEL").pipe(
  Config.withDefault("google/gemini-3.5-flash-lite"),
);

const captioningEnabled = Config.boolean("ASSET_CAPTIONING_ENABLED").pipe(Config.withDefault(true));

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

const CAPTION_MAX_OUTPUT_TOKENS = 2048;

const withCaptionRetry = withModelRetry({
  timeout: "45 seconds",
  schedule: makeModelRetrySchedule({
    base: "1 second",
    delayCap: "8 seconds",
    totalBudget: "30 seconds",
  }),
});

const CAPTION_INSTRUCTIONS = [
  "You describe images attached to messages so they can be searched later.",
  "Write `caption` as one or two plain sentences saying what the image shows: the subject, the kind of image (photo, screenshot, chart, diagram, document), and the most important detail.",
  "Write `ocrText` as the visible text in the image, transcribed verbatim in reading order with line breaks preserved. Do not translate, summarise, correct, or invent text. Use an empty string when the image has no legible text.",
].join("\n");

const AssetCaption = Schema.Struct({
  caption: Schema.String.annotations({
    description: "One or two sentences describing what the image shows.",
  }),
  ocrText: Schema.String.annotations({
    description: "Verbatim visible text in reading order, or an empty string when there is none.",
  }),
});

export class CaptionError extends Schema.TaggedError<CaptionError>()("CaptionError", {
  message: Schema.String,
}) {}

export interface CaptionImageOptions {
  readonly bytes: Uint8Array;
  readonly mediaType: string;
}

const generateCaption = Effect.fn("assets.caption.generate")(function* ({
  bytes,
  mediaType,
}: CaptionImageOptions) {
  const model = yield* Effect.orDie(captionModel);

  const response = yield* generateObject({
    model,
    prompt: Prompt.fromMessages([
      Prompt.makeMessage("system", { content: CAPTION_INSTRUCTIONS }),
      Prompt.makeMessage("user", {
        content: [
          Prompt.makePart("text", { text: "Caption this image and transcribe its text." }),
          Prompt.makePart("file", { mediaType, data: bytes }),
        ],
      }),
    ]),
    schema: AssetCaption,
    reasoningEffort: "minimal",
    maxOutputTokens: CAPTION_MAX_OUTPUT_TOKENS,
    observability: { spanName: "asset_caption", properties: { feature: "assets" } },
  }).pipe(
    withCaptionRetry,
    Effect.mapError(() => new CaptionError({ message: "Could not caption the image" })),
  );

  return { caption: response.value.caption.trim(), ocrText: response.value.ocrText.trim() };
});

export const captionImage = Effect.fn("assets.captionImage")(function* (
  options: CaptionImageOptions,
) {
  const enabled = yield* Effect.orDie(captioningEnabled);
  const playwright = yield* Effect.orDie(inPlaywright);

  yield* Effect.annotateCurrentSpan({
    "asset.bytes": options.bytes.byteLength,
    "asset.media_type": options.mediaType,
    "asset.caption.enabled": enabled && !playwright,
  });

  return yield* generateCaption(options).pipe(Effect.when(() => enabled && !playwright));
});
