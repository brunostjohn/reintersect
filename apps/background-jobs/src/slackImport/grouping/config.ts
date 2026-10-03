import type { GroupingCaps } from "@reintersect/slack-export/grouping";
import type { ReasoningEffort } from "#ai";
import { SLACK_IMPORT_FOLDS_MAX, SLACK_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Config, Option, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";

export const SLACK_GROUPING_NAMING_DEFAULT_MODEL = "openai/gpt-oss-120b";

export const SLACK_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER = ["cerebras"] as const;

export const SLACK_GROUPING_ESCALATION_DEFAULT_MODEL = "google/gemini-3.5-flash-lite";

export const SLACK_GROUPING_ESCALATION_DEFAULT_REASONING = "minimal" satisfies ReasoningEffort;

export const SLACK_GROUPING_EMBEDDING_DEFAULT_MODEL = "openai/text-embedding-3-small";

export const SLACK_GROUPING_EMBEDDING_DIMENSIONS = 512;

export const SLACK_GROUPING_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const SLACK_GROUPING_DEFAULT_CLASSIFIER = "jev";

export const SLACK_GROUPING_NAMING_CONCURRENCY = 8;

export const SLACK_GROUPING_ESCALATION_BATCH_SIZE = 25;

export const SLACK_GROUPING_ESCALATION_LLM_CONCURRENCY = 8;

export const SLACK_GROUPING_JEV_CONCURRENCY = 30;

export const SLACK_GROUPING_JEV_REQUESTS_PER_SECOND = 40;

const GENERAL_GROUP_SLOTS = 1;

export const SLACK_GROUPING_CAPS: GroupingCaps = {
  maxGroups: SLACK_IMPORT_GROUPS_MAX - GENERAL_GROUP_SLOTS,
  maxFolds: SLACK_IMPORT_FOLDS_MAX,
};

export const SlackGroupingProviderOrderSchema = Schema.compose(
  Schema.split(","),
  Schema.Array(Schema.Trim.pipe(Schema.nonEmptyString())).pipe(Schema.minItems(1)),
);

export const slackGroupingConfig = Config.all({
  namingModel: Config.string("AI_SLACK_GROUPING_NAMING_MODEL").pipe(
    Config.withDefault(SLACK_GROUPING_NAMING_DEFAULT_MODEL),
  ),
  namingProviderOrder: Config.option(
    Schema.Config("AI_SLACK_GROUPING_NAMING_PROVIDER", SlackGroupingProviderOrderSchema),
  ),
  namingReasoningEffort: Config.option(
    Config.literal(...REASONING_EFFORTS)("AI_SLACK_GROUPING_NAMING_REASONING"),
  ),
  escalationModel: Config.string("AI_SLACK_GROUPING_ESCALATION_MODEL").pipe(
    Config.withDefault(SLACK_GROUPING_ESCALATION_DEFAULT_MODEL),
  ),
  escalationProviderOrder: Config.option(
    Schema.Config("AI_SLACK_GROUPING_ESCALATION_PROVIDER", SlackGroupingProviderOrderSchema),
  ),
  escalationReasoningEffort: Config.literal(...REASONING_EFFORTS)(
    "AI_SLACK_GROUPING_ESCALATION_REASONING",
  ).pipe(Config.withDefault(SLACK_GROUPING_ESCALATION_DEFAULT_REASONING)),
  embeddingModel: Config.string("AI_SLACK_GROUPING_EMBEDDING_MODEL").pipe(
    Config.withDefault(SLACK_GROUPING_EMBEDDING_DEFAULT_MODEL),
  ),
  jevModel: Config.string("AI_SLACK_GROUPING_JEV_MODEL").pipe(
    Config.withDefault(SLACK_GROUPING_JEV_DEFAULT_MODEL),
  ),
  classifier: Config.literal(
    "jev",
    "llm",
  )("AI_SLACK_IMPORT_CLASSIFIER").pipe(Config.withDefault(SLACK_GROUPING_DEFAULT_CLASSIFIER)),
}).pipe(
  Config.map((config) => ({
    ...config,
    allowProviderFallbacks: true,
    namingProviderOrder: Option.orElse(config.namingProviderOrder, () =>
      Option.liftPredicate(
        SLACK_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER,
        () => config.namingModel === SLACK_GROUPING_NAMING_DEFAULT_MODEL,
      ),
    ),
  })),
);

export type SlackGroupingConfig = Config.Config.Success<typeof slackGroupingConfig>;
