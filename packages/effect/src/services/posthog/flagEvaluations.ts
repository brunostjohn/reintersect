import type { FeatureFlagEvaluations as BaseFeatureFlagEvaluations } from "posthog-node";
import type {
  FeatureFlagNames,
  FeatureFlagsOnlyBoolean,
  FeatureFlagsOnlyHasPayload,
  FeatureFlagsOnlyString,
} from "#services/posthog/types";
import type { FeatureFlagsAndTypes } from "#types/index";

export class FeatureFlagEvaluations {
  #featureFlagEvaluations: BaseFeatureFlagEvaluations;

  constructor(featureFlagEvaluations: BaseFeatureFlagEvaluations) {
    this.#featureFlagEvaluations = featureFlagEvaluations;
  }

  isEnabled(flag: FeatureFlagsOnlyBoolean): boolean {
    return this.#featureFlagEvaluations.isEnabled(flag);
  }

  getFlag<T extends FeatureFlagsOnlyString>(key: T): FeatureFlagsAndTypes[T]["type"] {
    return this.#featureFlagEvaluations.getFlag(key) as FeatureFlagsAndTypes[T]["type"];
  }

  getFlagPayload<T extends FeatureFlagsOnlyHasPayload>(key: T): FeatureFlagsAndTypes[T]["payload"] {
    return this.#featureFlagEvaluations.getFlagPayload(key) as FeatureFlagsAndTypes[T]["payload"];
  }

  onlyAccessed() {
    return new FeatureFlagEvaluations(this.#featureFlagEvaluations.onlyAccessed());
  }

  only(keys: FeatureFlagNames[]) {
    return new FeatureFlagEvaluations(this.#featureFlagEvaluations.only(keys));
  }

  get keys() {
    return this.#featureFlagEvaluations.keys as FeatureFlagNames[];
  }
}
