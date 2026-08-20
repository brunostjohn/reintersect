import type { ModelProvider } from "@reintersect/database";
import { queries } from "@reintersect/zero";
import { agentDevtoolsSeam } from "$lib/components/agents/devtoolsSeam.svelte";
import {
  type ConnectedProviderRecord,
  needsReconnect,
} from "$lib/components/ui/settings/parts/agents/providerRow";
import { useZeroQuery } from "$lib/components/zero";
import { dev } from "$lib/utils";

export type ModelProviderBlock = "none" | "stale";

export class ModelProviderGateState {
  readonly #query = useZeroQuery(() => queries.ai.modelProviders({}));

  readonly #rows = $derived((this.#query.current ?? []) as readonly ConnectedProviderRecord[]);

  readonly #stale = $derived(this.#rows.filter(needsReconnect));

  readonly #block = $derived.by(() => {
    const forced = dev ? (agentDevtoolsSeam.store?.forcedProviderGate ?? null) : null;

    if (forced === "unblock") return undefined;
    if (forced !== null) return forced;
    if (this.#query.error || this.#query.loading) return undefined;
    if (this.#query.notFound) return "none" as const;

    return this.#rows.length > 0 && this.#stale.length === this.#rows.length
      ? ("stale" as const)
      : undefined;
  });

  get blockedBy(): ModelProviderBlock | undefined {
    return this.#block;
  }

  get blocked() {
    return this.#block !== undefined;
  }

  get connectedProviders(): readonly ModelProvider[] {
    return this.#rows.map(({ provider }) => provider);
  }

  get staleProviders(): readonly ModelProvider[] {
    return this.#stale.map(({ provider }) => provider);
  }
}

export const useModelProviderGate = () => new ModelProviderGateState();
