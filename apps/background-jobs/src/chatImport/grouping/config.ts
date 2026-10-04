import type { GroupingCaps } from "@reintersect/chat-import/grouping";
import type { ReasoningEffort } from "#ai";
import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Config, Option, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";

export const CHAT_IMPORT_GROUPING_NAMING_DEFAULT_MODEL = "openai/gpt-oss-120b";

export const CHAT_IMPORT_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER = ["cerebras"] as const;

export const CHAT_IMPORT_GROUPING_ESCALATION_DEFAULT_MODEL = "google/gemini-3.5-flash-lite";

export const CHAT_IMPORT_GROUPING_ESCALATION_DEFAULT_REASONING =
  "minimal" satisfies ReasoningEffort;

export const CHAT_IMPORT_GROUPING_EMBEDDING_DEFAULT_MODEL = "openai/text-embedding-3-small";

export const CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS = 512;

export const CHAT_IMPORT_GROUPING_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const CHAT_IMPORT_GROUPING_DEFAULT_CLASSIFIER = "jev";

export const CHAT_IMPORT_GROUPING_NAMING_CONCURRENCY = 8;

export const CHAT_IMPORT_GROUPING_ESCALATION_BATCH_SIZE = 25;

export const CHAT_IMPORT_GROUPING_ESCALATION_LLM_CONCURRENCY = 8;

export const CHAT_IMPORT_GROUPING_JEV_CONCURRENCY = 30;

export const CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND = 40;

const GENERAL_GROUP_SLOTS = 1;

export const CHAT_IMPORT_GROUPING_CAPS: GroupingCaps = {
  maxGroups: CHAT_IMPORT_GROUPS_MAX - GENERAL_GROUP_SLOTS,
  maxFolds: CHAT_IMPORT_FOLDS_MAX,
};

export const ChatImportGroupingProviderOrderSchema = Schema.compose(
  Schema.split(","),
  Schema.Array(Schema.Trim.pipe(Schema.nonEmptyString())).pipe(Schema.minItems(1)),
);

export const chatImportGroupingConfig = Config.all({
  namingModel: Config.string("AI_SLACK_GROUPING_NAMING_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_GROUPING_NAMING_DEFAULT_MODEL),
  ),
  namingProviderOrder: Config.option(
    Schema.Config("AI_SLACK_GROUPING_NAMING_PROVIDER", ChatImportGroupingProviderOrderSchema),
  ),
  namingReasoningEffort: Config.option(
    Config.literal(...REASONING_EFFORTS)("AI_SLACK_GROUPING_NAMING_REASONING"),
  ),
  escalationModel: Config.string("AI_SLACK_GROUPING_ESCALATION_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_GROUPING_ESCALATION_DEFAULT_MODEL),
  ),
  escalationProviderOrder: Config.option(
    Schema.Config("AI_SLACK_GROUPING_ESCALATION_PROVIDER", ChatImportGroupingProviderOrderSchema),
  ),
  escalationReasoningEffort: Config.literal(...REASONING_EFFORTS)(
    "AI_SLACK_GROUPING_ESCALATION_REASONING",
  ).pipe(Config.withDefault(CHAT_IMPORT_GROUPING_ESCALATION_DEFAULT_REASONING)),
  embeddingModel: Config.string("AI_SLACK_GROUPING_EMBEDDING_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_GROUPING_EMBEDDING_DEFAULT_MODEL),
  ),
  jevModel: Config.string("AI_SLACK_GROUPING_JEV_MODEL").pipe(
    Config.withDefault(CHAT_IMPORT_GROUPING_JEV_DEFAULT_MODEL),
  ),
  classifier: Config.literal(
    "jev",
    "llm",
  )("AI_SLACK_IMPORT_CLASSIFIER").pipe(Config.withDefault(CHAT_IMPORT_GROUPING_DEFAULT_CLASSIFIER)),
}).pipe(
  Config.map((config) => ({
    ...config,
    allowProviderFallbacks: true,
    namingProviderOrder: Option.orElse(config.namingProviderOrder, () =>
      Option.liftPredicate(
        CHAT_IMPORT_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER,
        () => config.namingModel === CHAT_IMPORT_GROUPING_NAMING_DEFAULT_MODEL,
      ),
    ),
  })),
);

export type ChatImportGroupingConfig = Config.Config.Success<typeof chatImportGroupingConfig>;
