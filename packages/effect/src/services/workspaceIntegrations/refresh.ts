import type { IntegrationProvider } from "@reintersect/database";
import type { Duration } from "effect";
import type {
  EnsureFreshForOrgOptions,
  WorkspaceIntegrationFreshness,
} from "#types/workspaceIntegrations";
import { Effect, Option } from "effect";
import { isRefreshContended, withRefreshLock } from "#services/integrations/refreshLock";
import { collectFreshnessOutcomes } from "#services/integrations/utils";
import { getWorkspaceAdapter, notRefreshed } from "#services/workspaceIntegrations/adapters/index";
import { readWorkspaceIntegration } from "#services/workspaceIntegrations/persist";

const workspaceSubject = (orgId: string) => `workspace:${orgId}`;

interface RefreshWorkspaceProviderOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly horizon?: Duration.Duration;
}

const ensureFreshWorkspaceProvider = Effect.fn("workspaceIntegrations.refresh.ensureFreshProvider")(
  function* ({ orgId, provider, horizon }: RefreshWorkspaceProviderOptions) {
    const existing = yield* readWorkspaceIntegration({ orgId, provider });

    if (Option.isNone(existing)) return Option.none<WorkspaceIntegrationFreshness>();

    if (existing.value.status !== "Active") return Option.some(notRefreshed(existing.value));

    const adapter = getWorkspaceAdapter(provider);

    const due = yield* adapter.needsRefresh(existing.value, horizon);

    if (!due) return Option.some(notRefreshed(existing.value));

    const refreshed = yield* withRefreshLock(
      { provider, subject: workspaceSubject(orgId) },
      adapter.refreshUnderLock({ orgId, horizon }),
    ).pipe(Effect.catchIf(isRefreshContended, () => Effect.succeed(notRefreshed(existing.value))));

    return Option.some(refreshed);
  },
);

export const ensureFreshForOrgFlow = Effect.fn("workspaceIntegrations.refresh.ensureFreshForOrg")(
  function* ({ orgId, providers, horizon }: EnsureFreshForOrgOptions) {
    return yield* collectFreshnessOutcomes(providers, (provider) =>
      ensureFreshWorkspaceProvider({ orgId, provider, horizon }),
    );
  },
);
