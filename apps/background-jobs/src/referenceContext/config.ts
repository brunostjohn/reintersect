import { Config, Duration } from "effect";
import { REASONING_EFFORTS } from "#ai";

export const referenceContextModel = Config.string("AI_LINK_CONTEXT_MODEL").pipe(
  Config.withDefault("openai/gpt-5.6-luna"),
);

export const referenceContextReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_LINK_CONTEXT_REASONING",
).pipe(Config.withDefault("low"));

export const referenceContextDailyCap = Config.integer("REFERENCE_CONTEXT_DAILY_CAP").pipe(
  Config.withDefault(300),
);

export const REFERENCE_CONTEXT_TIMEOUT = Duration.seconds(20);

export const REFERENCE_CONTEXTS_PER_POST_MAX = 8;

export const REFERENCE_CONTEXT_MAX_ATTEMPTS = 6;

export const REFERENCE_CONTEXT_THREAD_MIN_PROSE = 80;

export const REFERENCE_CONTEXT_LINE_MAX_CHARS = 240;

export const REFERENCE_CONTEXT_QUOTE_MIN_CHARS = 20;

export const REFERENCE_CONTEXT_QUOTE_MAX_CHARS = 400;

export const REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS = 6000;
