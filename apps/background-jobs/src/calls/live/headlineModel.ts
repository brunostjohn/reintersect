import type { GenerationObservability } from "#ai/generationObservability";
import type { CallHeadlineModelShape } from "./types";
import { CALL_HEADLINE_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { Config, Context, Effect, Layer, Option } from "effect";
import { generateText } from "#ai";
import { REPLY_HINT_MODEL } from "#memory/replyHints";

type HeadlineModelServices = Effect.Effect.Context<ReturnType<typeof generateText>>;

const CALL_HEADLINE_OBSERVABILITY = {
  spanName: "call_live_headline",
  prompt: { name: "call-headline", version: CALL_HEADLINE_PROMPT_VERSION },
  properties: { feature: "calls_live", reasoning_effort: "minimal" },
} satisfies GenerationObservability;

export class CallHeadlineModel extends Context.Tag(
  "@reintersect/background-jobs/CallHeadlineModel",
)<CallHeadlineModel, CallHeadlineModelShape>() {}

export const CallHeadlineModelLive = Layer.effect(
  CallHeadlineModel,
  Effect.gen(function* () {
    const context = yield* Effect.context<HeadlineModelServices>();

    const model = yield* Config.option(Config.string("AI_CALL_HEADLINE_MODEL")).pipe(
      Effect.map(Option.getOrElse(() => REPLY_HINT_MODEL)),
    );

    return {
      generate: (prompt: string) =>
        generateText({
          model,
          prompt,
          reasoningEffort: "minimal",
          observability: CALL_HEADLINE_OBSERVABILITY,
        }).pipe(
          Effect.map(({ text }) => text),
          Effect.provide(context),
        ),
    };
  }),
);
