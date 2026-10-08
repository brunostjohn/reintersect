import type { ConversationType } from "@reintersect/database/browser";
import type { HarnessKind } from "./types";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import { watch } from "runed";
import { useModelProviderGate } from "$lib/components/agents/hooks/useModelProviderGate.svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { LastAgentKindStore } from "$lib/preferences/agentModel.svelte";
import { agentAvailability } from "./agentKind";

export class AgentSelection {
  readonly #onChange: () => (kind: ConversationType) => void;
  readonly #lastAgentKind;
  readonly availability;
  readonly connectProvider;
  connectOpen = $state(false);
  #connectKind = $state<HarnessKind>();
  #awaitingConnection = $state(false);

  constructor(onChange: () => (kind: ConversationType) => void) {
    const auth = useAuthContext();
    const providers = useModelProviderGate();

    this.#onChange = onChange;
    this.#lastAgentKind = new LastAgentKindStore(auth.userId);
    this.availability = $derived(
      agentAvailability({
        connected: providers.connectedProviders,
        stale: providers.staleProviders,
      }),
    );
    this.connectProvider = $derived(
      this.#connectKind === undefined ? undefined : HARNESS_MODEL_PROVIDER[this.#connectKind],
    );

    watch([onChange, () => this.availability], ([apply, next]) => {
      if (
        this.#awaitingConnection &&
        this.#connectKind !== undefined &&
        next[this.#connectKind] === "ready"
      ) {
        this.#awaitingConnection = false;
        this.#lastAgentKind.set(this.#connectKind);
      }

      apply(this.#lastAgentKind.resolve(next));
    });
  }

  select = (kind: ConversationType) => {
    this.#awaitingConnection = false;
    this.#lastAgentKind.set(kind);
    this.#onChange()(kind);
  };

  connect = (kind: HarnessKind) => {
    this.#connectKind = kind;
    this.#awaitingConnection = true;
    this.connectOpen = true;
  };
}
