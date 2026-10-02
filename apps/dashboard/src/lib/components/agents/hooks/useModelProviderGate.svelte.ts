import type { ModelProvider } from "@reintersect/database";
import type { ConversationType } from "@reintersect/database/browser";
import { lockedModelProvider } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import {
  type ConnectedProviderRecord,
  needsReconnect,
} from "$lib/components/ui/settings/parts/agents/providerRow";
import { useZeroQuery } from "$lib/components/zero";
import { dev } from "$lib/utils";

export type ModelProviderBlock = "none" | "stale" | "missingForModel" | "missingForAgent";

interface ModelProviderGateInputs {
  requiredProvider?: ModelProvider | null;
  lockedAgent?: ConversationType;
}

export class ModelProviderGateState {
  readonly #inputs: () => ModelProviderGateInputs;
  readonly #locked: ModelProvider | null;

  constructor(inputs: () => ModelProviderGateInputs = () => ({})) {
    this.#inputs = inputs;
    this.#locked = $derived(
      Option.getOrNull(
        Option.flatMap(Option.fromNullable(this.#inputs().lockedAgent), lockedModelProvider),
      ),
    );
  }

  readonly #query = useZeroQuery(() => queries.ai.modelProviders({}));

  readonly #rows = $derived((this.#query.current ?? []) as readonly ConnectedProviderRecord[]);

  readonly #connected = $derived(Array.dedupe(this.#rows.map(({ provider }) => provider)));

  readonly #usable = $derived(
    Array.dedupe(this.#rows.filter((row) => !needsReconnect(row)).map(({ provider }) => provider)),
  );

  readonly #stale = $derived(
    this.#connected.filter((provider) => !this.#usable.includes(provider)),
  );

  readonly #staleProviders = $derived(
    this.#stale.filter((provider) => this.#locked === null || provider === this.#locked),
  );

  readonly #lockedBlock = $derived.by(() => {
    const locked = this.#locked;

    if (locked === null) return undefined;
    if (!this.#connected.includes(locked)) return "missingForAgent" as const;
    if (!this.#usable.includes(locked)) return "stale" as const;

    return undefined;
  });

  readonly #block = $derived.by(() => {
    const forced = dev ? (agentDevtoolsSeam.store?.forcedProviderGate ?? null) : null;

    if (forced === "unblock") return undefined;
    if (forced !== null) return forced;
    if (this.#query.error || this.#query.loading) return undefined;
    if (this.#locked !== null) return this.#lockedBlock;
    if (this.#query.notFound) return "none" as const;

    if (this.#connected.length > 0 && this.#stale.length === this.#connected.length) {
      return "stale" as const;
    }

    const required = this.#inputs().requiredProvider;

    if (required != null && this.#usable.length > 0 && !this.#usable.includes(required)) {
      return "missingForModel" as const;
    }

    return undefined;
  });

  get loading() {
    return !(this.#query.complete || this.#query.error);
  }

  get blockedBy(): ModelProviderBlock | undefined {
    return this.#block;
  }

  get blocked() {
    return this.#block !== undefined;
  }

  get connectedProviders(): readonly ModelProvider[] {
    return this.#connected;
  }

  get staleProviders(): readonly ModelProvider[] {
    return this.#staleProviders;
  }
}

export const useModelProviderGate = (inputs?: () => ModelProviderGateInputs) =>
  new ModelProviderGateState(inputs);
