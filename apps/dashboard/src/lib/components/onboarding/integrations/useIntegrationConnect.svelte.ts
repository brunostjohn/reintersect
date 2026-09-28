import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { QueryResultType } from "@reintersect/database/zero";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { createMutation } from "@tanstack/svelte-query";
import { Array, Effect, Option } from "effect";
import { analytics } from "$lib/analytics";
import { useZeroQuery } from "$lib/components/zero";
import { eq, IntegrationsRPCClient } from "$lib/effect";

export type IntegrationConnectPhase = "idle" | "waiting" | "failed";

export type WorkspaceIntegrationRow = QueryResultType<
  typeof queries.integrations.workspaceIntegrations
>[number];

export const integrationCompletePath = (provider: IntegrationProviderValue) =>
  `/integrations/complete?provider=${integrationToolkitSlug(provider)}`;

export class IntegrationConnectState {
  readonly #provider: IntegrationProviderValue;
  readonly #eventProperties;
  readonly #query;
  readonly #beginMutation;
  readonly #connected;

  #phase = $state<IntegrationConnectPhase>("idle");
  #authorizeUrl = $state<string | null>(null);
  #popupBlocked = $state(false);
  #awaitedConnection = false;

  constructor(provider: IntegrationProviderValue) {
    this.#provider = provider;
    this.#eventProperties = {
      tool: provider.toLowerCase(),
      kind: "integration",
      scope: "workspace",
    } as const;

    this.#query = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

    this.#connected = $derived(
      Array.findFirst(
        this.#query.current ?? [],
        (row) => row.provider === provider && row.status === "Active",
      ).pipe(Option.getOrNull),
    );

    this.#beginMutation = createMutation(() =>
      eq.mutationOptions({
        mutationFn: Effect.fnUntraced(function* (target: IntegrationProviderValue) {
          const client = yield* IntegrationsRPCClient;

          return yield* client.BeginWorkspaceIntegration({
            provider: target,
            returnTo: integrationCompletePath(target),
          });
        }),
      }),
    );

    $effect(() => {
      if (this.#connected === null) return;

      if (this.#awaitedConnection) {
        this.#awaitedConnection = false;

        analytics.capture("onboarding_tool_connected", this.#eventProperties);
      }

      this.#phase = "idle";
      this.#authorizeUrl = null;
      this.#popupBlocked = false;
    });
  }

  get provider() {
    return this.#provider;
  }

  get phase() {
    return this.#phase;
  }

  get authorizeUrl() {
    return this.#authorizeUrl;
  }

  get popupBlocked() {
    return this.#popupBlocked;
  }

  get connected() {
    return this.#connected;
  }

  openSetup(open: () => void) {
    analytics.capture("onboarding_tool_connect_clicked", this.#eventProperties);

    open();
  }

  async begin() {
    const tab = window.open("", "_blank");

    if (tab !== null) tab.opener = null;

    this.#authorizeUrl = null;
    this.#popupBlocked = tab === null;
    this.#phase = "waiting";
    this.#awaitedConnection = true;

    analytics.capture("onboarding_tool_connect_clicked", this.#eventProperties);

    try {
      const { authorizeUrl } = await this.#beginMutation.mutateAsync(this.#provider);

      if (tab === null) this.#authorizeUrl = authorizeUrl;
      else tab.location.href = authorizeUrl;
    } catch {
      tab?.close();

      this.#phase = "failed";
      this.#awaitedConnection = false;

      analytics.capture("onboarding_tool_connect_failed", {
        ...this.#eventProperties,
        reason: "begin",
      });
    }
  }
}

export const useIntegrationConnect = (provider: IntegrationProviderValue) =>
  new IntegrationConnectState(provider);
