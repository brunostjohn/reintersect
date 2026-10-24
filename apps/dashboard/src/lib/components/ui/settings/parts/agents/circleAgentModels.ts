import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { FIXTURE_MODEL_PREFIX } from "$lib/components/agents/composer/modelMenuTree";

export const CIRCLE_AGENT_PROVIDERS = [
  "AnthropicClaudeCode",
  "OpenAICodex",
] as const satisfies ReadonlyArray<ModelProvider>;

const FALLBACK_PROVIDER: ModelProvider = "AnthropicClaudeCode";
const PREFERRED_EFFORT: ReasoningEffort = "medium";

export interface CircleAgentModelChoice {
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

export const selectableModels = (models: ReadonlyArray<ModelDetails>) =>
  Array.filter(models, (model) => !model.id.startsWith(FIXTURE_MODEL_PREFIX));

export const providerModels = (models: ReadonlyArray<ModelDetails>, provider: ModelProvider) =>
  Array.filter(selectableModels(models), (model) => model.provider === provider);

export const effectiveEffort = (model: ModelDetails, stored: ReasoningEffort | null | undefined) =>
  pipe(
    Option.fromNullable(model.reasoningEfforts),
    Option.flatMap((supported) =>
      Array.findFirst(
        [stored, PREFERRED_EFFORT, model.defaultReasoningEffort, ...supported],
        (effort): effort is ReasoningEffort => effort != null && supported.includes(effort),
      ),
    ),
    Option.getOrNull,
  );

export const choiceFor = (model: ModelDetails, reasoningEffort: ReasoningEffort | null) => ({
  provider: model.provider,
  modelId: model.id,
  reasoningEffort: effectiveEffort(model, reasoningEffort),
});

export const choiceModel = (models: ReadonlyArray<ModelDetails>, choice: CircleAgentModelChoice) =>
  Option.getOrUndefined(
    Array.findFirst(
      models,
      (model) => model.provider === choice.provider && model.id === choice.modelId,
    ),
  );

const providerOrder = (preferred: ModelProvider | null) => {
  const first = preferred ?? FALLBACK_PROVIDER;

  return [first, ...Array.filter(CIRCLE_AGENT_PROVIDERS, (provider) => provider !== first)];
};

export interface WorkspaceDefaultOptions {
  readonly models: ReadonlyArray<ModelDetails>;
  readonly workspaceModels: ReadonlyArray<CircleAgentModelChoice>;
  readonly preferredProvider: ModelProvider | null;
}

export const resolveWorkspaceDefault = ({
  models,
  workspaceModels,
  preferredProvider,
}: WorkspaceDefaultOptions) =>
  pipe(
    providerOrder(preferredProvider),
    Array.filterMap((provider) =>
      Array.findFirst(workspaceModels, (row) => row.provider === provider),
    ),
    Array.filterMap((row) =>
      pipe(
        Option.fromNullable(choiceModel(selectableModels(models), row)),
        Option.map((model) => ({
          model,
          reasoningEffort: effectiveEffort(model, row.reasoningEffort),
        })),
      ),
    ),
    Array.head,
    Option.getOrUndefined,
  );
