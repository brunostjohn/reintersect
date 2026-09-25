import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { WorkspaceIntegrationDefinition } from "./types";
import type { useGranolaConnect } from "./useGranolaConnect.svelte";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { eq, IntegrationsRPCClient } from "$lib/effect";

type GranolaConnect = ReturnType<typeof useGranolaConnect>;

class WorkspaceIntegrationConnectStore {
  readonly #granola: GranolaConnect;

  readonly #beginMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (provider: IntegrationProviderValue) {
        const client = yield* IntegrationsRPCClient;

        return yield* client.BeginWorkspaceIntegration({ provider });
      }),
    }),
  );

  #connecting = $state<IntegrationProviderValue | null>(null);

  constructor(granola: GranolaConnect) {
    this.#granola = granola;
  }

  isConnecting = (provider: IntegrationProviderValue) => this.#connecting === provider;

  start = (definition: WorkspaceIntegrationDefinition) => {
    if (definition.auth === "apiKey") {
      this.#granola.start();
      return;
    }

    void this.#authorize(definition.provider);
  };

  #authorize = async (provider: IntegrationProviderValue) => {
    if (this.#connecting !== null) return;

    this.#connecting = provider;

    try {
      const { authorizeUrl } = await this.#beginMutation.mutateAsync(provider);

      window.location.assign(authorizeUrl);
    } catch {
      this.#connecting = null;
      toast.error(
        m.settings_workspace_integrations_connect_failed({
          providerLabel: integrationProviderLabel(provider),
        }),
      );
    }
  };
}

export const useWorkspaceIntegrationConnect = (granola: GranolaConnect) =>
  new WorkspaceIntegrationConnectStore(granola);
