import type { ModelProvider } from "@reintersect/database";
import type { MutatorResult } from "@reintersect/database/zero";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { Array, Option, pipe } from "effect";
import { PROVIDERS } from "@/components/settings/agents/providerAccounts";
import { showToast } from "@/lib/toast";

export interface CircleAgentModelChoice {
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

const FALLBACK_PROVIDER: ModelProvider = "AnthropicClaudeCode";
const PREFERRED_EFFORT: ReasoningEffort = "medium";

export const EFFORT_LABELS: Record<ReasoningEffort, () => string> = {
  high: m.agents_reasoning_effort_high,
  low: m.agents_reasoning_effort_low,
  max: m.agents_reasoning_effort_max,
  medium: m.agents_reasoning_effort_medium,
  xhigh: m.agents_reasoning_effort_xhigh,
};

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

export const choiceFor = (
  model: ModelDetails,
  reasoningEffort: ReasoningEffort | null,
): CircleAgentModelChoice => ({
  provider: model.provider,
  modelId: model.id,
  reasoningEffort: effectiveEffort(model, reasoningEffort),
});

export const choiceModel = (
  models: ReadonlyArray<ModelDetails>,
  choice: Pick<CircleAgentModelChoice, "provider" | "modelId">,
) =>
  Option.getOrUndefined(
    Array.findFirst(
      models,
      (model) => model.provider === choice.provider && model.id === choice.modelId,
    ),
  );

export interface WorkspaceDefaultOptions {
  readonly models: ReadonlyArray<ModelDetails>;
  readonly workspaceModels: ReadonlyArray<CircleAgentModelChoice>;
  readonly preferredProvider: ModelProvider | null;
}

export const resolveWorkspaceDefault = ({
  models,
  workspaceModels,
  preferredProvider,
}: WorkspaceDefaultOptions) => {
  const first = preferredProvider ?? FALLBACK_PROVIDER;
  return pipe(
    [first, ...PROVIDERS.filter((provider) => provider !== first)],
    Array.filterMap((provider) =>
      Array.findFirst(workspaceModels, (row) => row.provider === provider),
    ),
    Array.filterMap((row) => Option.fromNullable(choiceModel(models, row))),
    Array.head,
    Option.getOrUndefined,
  );
};

export const settleSettingMutation = ({ server }: MutatorResult) => {
  const fail = (error: unknown) => {
    captureException(error);
    showToast({ kind: "error", title: m.settings_agents_overview_save_setting_failed() });
  };
  void server.then((settled) => {
    if (settled.type === "error") fail(new Error(settled.error.message));
  }, fail);
};
