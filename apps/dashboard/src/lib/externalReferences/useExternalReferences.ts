import type { ExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceError,
  type ExternalReferenceRateLimited,
  type ExternalReferenceTarget,
  ExternalReferenceUnavailable,
  LinearIssueSearchQuery,
} from "@reintersect/effect/schema";
import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { useQueryClient } from "@tanstack/svelte-query";
import { Clock, Effect, Schema } from "effect";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { eq, IntegrationsRPCClient } from "$lib/effect";
import { useOrgPermissions } from "$lib/hooks";
import { referenceNavigationDetails, referenceQueryKey } from "./cacheIdentity";

const ExternalReferenceQueryFailure = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: ExternalReferenceError,
});

const rethrowExternalReferenceFailure = (error: unknown) => {
  throw Schema.is(ExternalReferenceQueryFailure)(error) ? error.failure : error;
};

interface ReferenceCooldownOptions {
  scope: string;
  provider: ExternalReferenceTarget["provider"];
  error: ExternalReferenceRateLimited;
}

export const useExternalReferences = () => {
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const permissions = useOrgPermissions();
  const workspace = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));
  const personal = useZeroQuery(() => queries.integrations.integrationConnections({}));
  queryClient.setQueryDefaults(["externalReference"], { staleTime: 30_000, gcTime: 120_000 });
  queryClient.setQueryDefaults(["externalReferenceCooldown"], { gcTime: 86_400_000 });
  const scopeKey: ExternalReferenceAdapter["scopeKey"] = (provider = "linear") => {
    const integrationProvider = provider === "github" ? "Github" : "Linear";
    const shared = workspace.current?.find(
      (row) => row.provider === integrationProvider && row.organizationId === auth.orgId,
    );
    const owned = personal.current?.find(
      (row) => provider === "linear" && row.provider === "Linear" && row.memberId === auth.memberId,
    );

    return JSON.stringify([
      auth.orgId,
      auth.memberId,
      provider,
      shared ? [shared.id, shared.accountExternalId, shared.status, shared.updatedAt] : null,
      owned ? [owned.id, owned.accountExternalId, owned.updatedAt] : null,
    ]);
  };

  const checkCooldown = (scope: string) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const cooldown = queryClient.getQueryData<ExternalReferenceRateLimited>([
        "externalReferenceCooldown",
        scope,
      ]);

      if (cooldown && cooldown.retryAt > now) return yield* cooldown;
    });

  const recordCooldown = ({ scope, provider, error }: ReferenceCooldownOptions) =>
    Effect.sync(() => {
      if (scope !== scopeKey(provider)) return;

      queryClient.setQueryData<ExternalReferenceRateLimited>(
        ["externalReferenceCooldown", scope],
        (previous) => (previous && previous.retryAt > error.retryAt ? previous : error),
      );
    });

  const queryOptions: ExternalReferenceAdapter["queryOptions"] = (target) => {
    const scope = scopeKey(target.provider);

    const options = eq.queryOptions({
      queryKey: referenceQueryKey(scope, target),
      queryFn: () =>
        Effect.gen(function* () {
          const client = yield* IntegrationsRPCClient;

          if (scope !== scopeKey(target.provider)) {
            return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
          }

          yield* checkCooldown(scope);
          const details = yield* client
            .ResolveExternalReference({ target })
            .pipe(
              Effect.tapErrorTag("ExternalReferenceRateLimited", (error) =>
                recordCooldown({ scope, provider: target.provider, error }),
              ),
            );

          if (scope !== scopeKey(target.provider)) {
            return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
          }

          if (details.provider !== target.provider) {
            return yield* new ExternalReferenceUnavailable({
              message: "Unexpected reference provider.",
            });
          }

          return { ...details, url: details.url.replace(/#.*$/s, "") };
        }),
    });

    return {
      queryKey: options.queryKey,
      queryFn: (context) =>
        Promise.resolve(options.queryFn(context)).catch(rethrowExternalReferenceFailure),
      select: (details) => referenceNavigationDetails(details, target),
      staleTime: 30_000,
      gcTime: 120_000,
      retry: false,
      refetchOnMount: true,
      refetchOnWindowFocus: false,
    };
  };

  setExternalReferenceAdapter({
    onReferenceInserted: ({ provider, source }) =>
      analytics.capture("external_reference_inserted", { provider, source }),
    linearAccountSettingsHref: resolve("/settings/agents/connectors"),
    get linearWorkspaceSettingsHref() {
      return permissions.hasRole(["admin", "owner"])
        ? resolve("/settings/workspace/integrations")
        : undefined;
    },
    get githubWorkspaceSettingsHref() {
      return permissions.hasRole(["admin", "owner"])
        ? resolve("/settings/workspace/integrations")
        : undefined;
    },
    queryOptions,
    searchQueryOptions: (query, filter = "all") => {
      const scope = scopeKey();
      const normalizedQuery = query.trim();
      const options = eq.queryOptions({
        queryKey: ["linearIssueSearch", scope, normalizedQuery, filter],
        queryFn: () =>
          Effect.gen(function* () {
            const client = yield* IntegrationsRPCClient;

            if (scope !== scopeKey()) {
              return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
            }

            yield* checkCooldown(scope);
            const result = yield* client
              .SearchLinearIssues({
                query: normalizedQuery,
                filter,
              })
              .pipe(
                Effect.tapErrorTag("ExternalReferenceRateLimited", (error) =>
                  recordCooldown({ scope, provider: "linear", error }),
                ),
              );

            if (scope !== scopeKey()) {
              return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
            }

            yield* Effect.sync(() => {
              result.issues.forEach((issue) => {
                const details = { ...issue, url: issue.url.replace(/#.*$/s, "") };
                queryClient.setQueryData(referenceQueryKey(scope, details), details);
                queryClient.setQueryData(
                  referenceQueryKey(scope, {
                    provider: issue.provider,
                    identifier: issue.identifier,
                  }),
                  details,
                );
              });
            });

            return result;
          }),
      });

      return {
        queryKey: options.queryKey,
        queryFn: (context) =>
          Promise.resolve(options.queryFn(context)).catch(rethrowExternalReferenceFailure),
        enabled: Schema.is(LinearIssueSearchQuery)(normalizedQuery),
        staleTime: 30_000,
        gcTime: 120_000,
        retry: false,
        refetchOnWindowFocus: false,
      };
    },
    resolve: (target) =>
      queryClient
        .fetchQuery(queryOptions(target))
        .then((details) => referenceNavigationDetails(details, target)),
    scopeKey,
  });
};
