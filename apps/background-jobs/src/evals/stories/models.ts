import type { OpenRouterCatalog } from "#evals/documents/catalog";
import { ModelProvider } from "@reintersect/database";
import { Array, Console, Effect, Option, Schema } from "effect";
import { loadOpenRouterCatalog } from "#evals/documents/catalog";

export const STORY_OPENROUTER_BAKE_OFF_MODELS = [
  "anthropic/claude-opus-5.5",
  "openai/gpt-6.1-sol",
  "anthropic/claude-sonnet-5.5",
] as const;

export const STORY_JUDGE_MODEL = "openai/gpt-5.6-sol";

export const STORY_JUDGE_REASONING = "low" as const;

export const STORY_MODEL_ROLES = ["frontier", "light", "judge"] as const;

export type StoryModelRole = (typeof STORY_MODEL_ROLES)[number];

export const STORY_SUBSCRIPTION_MODELS = {
  AnthropicClaudeCode: {
    frontier: ["claude-opus-5-5", "claude-opus-5"],
    light: ["claude-sonnet-5-5", "claude-sonnet-5"],
    judge: ["claude-opus-5-5", "claude-opus-5"],
  },
  OpenAICodex: {
    frontier: ["gpt-6.1-sol", "gpt-5.6-sol"],
    light: ["gpt-6-luna", "gpt-5.6-luna"],
    judge: ["gpt-5.6-sol", "gpt-6.1-sol"],
  },
} as const satisfies Record<
  ModelProvider,
  Record<StoryModelRole, Array.NonEmptyReadonlyArray<string>>
>;

export interface StorySubscriptionCandidate {
  readonly provider: ModelProvider;
  readonly model: string;
}

export const STORY_SUBSCRIPTION_BAKE_OFF = [
  { provider: ModelProvider.AnthropicClaudeCode, model: "claude-opus-5-5" },
  { provider: ModelProvider.AnthropicClaudeCode, model: "claude-sonnet-5-5" },
  { provider: ModelProvider.OpenAICodex, model: "gpt-6.1-sol" },
] as const satisfies ReadonlyArray<StorySubscriptionCandidate>;

export const STORY_EVAL_MODELS = [
  ...Array.map(STORY_OPENROUTER_BAKE_OFF_MODELS, (id) => ({ id, role: "bake-off" as const })),
  { id: STORY_JUDGE_MODEL, role: "judge" as const },
];

const TOKENS_PER_MILLION = 1_000_000;

export class StoryEvalModelsMissingError extends Schema.TaggedError<StoryEvalModelsMissingError>()(
  "StoryEvalModelsMissingError",
  { missing: Schema.Array(Schema.String), message: Schema.String },
) {}

export const checkStoryEvalModels = (catalog: OpenRouterCatalog) =>
  Array.map(STORY_EVAL_MODELS, ({ id, role }) => {
    const model = Array.findFirst(catalog.data, (entry) => entry.id === id);

    return {
      id,
      role,
      found: Option.isSome(model),
      promptUsdPerMillion: Option.map(model, ({ pricing }) => pricing.prompt * TOKENS_PER_MILLION),
      completionUsdPerMillion: Option.map(
        model,
        ({ pricing }) => pricing.completion * TOKENS_PER_MILLION,
      ),
      contextLength: Option.flatMap(model, (entry) => Option.fromNullable(entry.context_length)),
      structuredOutputs: Option.exists(model, (entry) =>
        Array.contains(entry.supported_parameters ?? [], "structured_outputs"),
      ),
    };
  });

export type StoryEvalModelCheck = ReturnType<typeof checkStoryEvalModels>[number];

const priceText = (usd: Option.Option<number>) =>
  Option.match(usd, { onNone: () => "?", onSome: (value) => `$${value.toFixed(2)}` });

const checkLine = (check: StoryEvalModelCheck) => {
  const structured = check.structuredOutputs ? "yes" : "no";

  if (!check.found) return `  MISSING  ${check.id} (${check.role}) is not in the catalogue`;

  return `  ok       ${check.id} (${check.role}) input ${priceText(check.promptUsdPerMillion)}/M, output ${priceText(check.completionUsdPerMillion)}/M, structured outputs ${structured}`;
};

export const renderModelChecks = (checks: ReadonlyArray<StoryEvalModelCheck>) =>
  Array.join(
    [
      "stories models, OpenRouter catalogue for --provider=OpenRouter (no completion calls):",
      ...Array.map(checks, checkLine),
    ],
    "\n",
  );

export const verifyStoryEvalModels = Effect.fn("evals.stories.models")(function* (
  catalogPath: Option.Option<string>,
) {
  const catalog = yield* loadOpenRouterCatalog(catalogPath);
  const checks = checkStoryEvalModels(catalog);
  const missing = Array.filterMap(checks, ({ id, found }) =>
    Option.liftPredicate(id, () => !found),
  );

  yield* Console.log(renderModelChecks(checks));

  if (Array.isNonEmptyReadonlyArray(missing)) {
    return yield* new StoryEvalModelsMissingError({
      missing,
      message: `Missing from the OpenRouter catalogue: ${Array.join(missing, ", ")}`,
    });
  }

  return checks;
});
