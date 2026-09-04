import type { ModelDetails } from "@reintersect/effect/schema";
import { Array } from "effect";
import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";

export const FIXTURE_MODEL_PREFIX = "fixture:";
export const DEV_MODEL_GROUP_KEY = "dev";
export const DEV_MODEL_GROUP_LABEL = "Dev";

export interface ModelMenuGroup {
  readonly key: string;
  readonly label: string;
  readonly models: readonly ModelDetails[];
}

export const modelMenuGroups = (models: readonly ModelDetails[]): readonly ModelMenuGroup[] => {
  const [real, fixtures] = Array.partition(models, (model) =>
    model.id.startsWith(FIXTURE_MODEL_PREFIX),
  );
  const providers = Array.dedupe(Array.map(real, (model) => model.provider));
  const providerGroups = Array.map(providers, (provider) => ({
    key: provider,
    label: providerDisplayName(provider),
    models: Array.filter(real, (model) => model.provider === provider),
  }));

  if (fixtures.length === 0) return providerGroups;

  return [
    ...providerGroups,
    { key: DEV_MODEL_GROUP_KEY, label: DEV_MODEL_GROUP_LABEL, models: fixtures },
  ];
};
