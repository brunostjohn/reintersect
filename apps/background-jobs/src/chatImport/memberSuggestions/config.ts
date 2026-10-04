import type { MatchConfidence } from "#chatImport/memberSuggestions/types";
import { Config } from "effect";
import { REASONING_EFFORTS, type ReasoningEffort } from "#ai";

export const CHAT_IMPORT_MATCH_DEFAULT_MODEL = "openai/gpt-5.6-luna";

export const CHAT_IMPORT_MATCH_DEFAULT_REASONING = "low" satisfies ReasoningEffort;

export const CHAT_IMPORT_MATCH_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const CHAT_IMPORT_MATCH_DEFAULT_CLASSIFIER = "llm";

export const CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR = "medium" satisfies MatchConfidence;

export const CHAT_IMPORT_MATCH_CONCURRENCY = 8;

export const CHAT_IMPORT_MATCH_SHORTLIST_SIZE = 5;

export const CHAT_IMPORT_MATCH_SHORTLIST_FLOOR = 0.3;

export const chatImportMatchConfig = Config.all({
  classifier: Config.literal(
    "jev",
    "llm",
  )("AI_CHAT_IMPORT_MATCH_CLASSIFIER").pipe(
    Config.withDefault(CHAT_IMPORT_MATCH_DEFAULT_CLASSIFIER),
  ),
  llmModel: Config.string("AI_CHAT_IMPORT_MATCH_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_MATCH_DEFAULT_MODEL),
  ),
  reasoningEffort: Config.literal(...REASONING_EFFORTS)("AI_CHAT_IMPORT_MATCH_REASONING").pipe(
    Config.withDefault(CHAT_IMPORT_MATCH_DEFAULT_REASONING),
  ),
  jevModel: Config.string("AI_CHAT_IMPORT_MATCH_JEV_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_MATCH_JEV_DEFAULT_MODEL),
  ),
});
