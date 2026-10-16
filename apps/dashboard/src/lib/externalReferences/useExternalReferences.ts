import type { ExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
import type { CreateQueryOptions } from "@tanstack/svelte-query";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceError,
  ExternalReferenceRateLimited,
  type ExternalReferenceTarget,
  ExternalReferenceUnavailable,
  externalRefOfTarget,
  type GithubSearchFilter,
  GithubSearchQuery,
  type LinearIssueSearchFilter,
  LinearIssueSearchQuery,
  parseReintersectReferenceUrl,
} from "@reintersect/effect/schema";
import { parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import {
  referenceNavigationDetails,
  setExternalReferenceAdapter,
} from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { useQueryClient } from "@tanstack/svelte-query";
import { Clock, Effect, Option, Schema } from "effect";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { eq, IntegrationsRPCClient, ReintersectClientRuntime } from "$lib/effect";
import { useOrgPermissions } from "$lib/hooks";
import { APP_ORIGINS, SHARE_ORIGINS } from "./origins";
import { makeResolveCache, ResolveRequest } from "./resolveCache";

const ExternalReferenceQueryFailure = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: ExternalReferenceError,
});

const rethrowExternalReferenceFailure = (error: unknown) => {
  throw Schema.is(ExternalReferenceQueryFailure)(error) ? error.failure : error;
};

const embedOf = (provider: ExternalReferenceTarget["provider"], url: string) =>
  parseEmbedUrl(url).pipe(
    Option.filter(() => provider === "web"),
    Option.map(({ _tag }) => _tag),
    Option.getOrUndefined,
  );

const INTEGRATION_PROVIDERS = {
  github: "Github",
  granola: "Granola",
  linear: "Linear",
} as const;

interface ReferenceCooldownOptions {
  scope: string;
  provider: ExternalReferenceTarget["provider"];
  error: ExternalReferenceRateLimited;
}

type ReferenceSearchError = Effect.Effect.Error<ReturnType<IntegrationsRPCClient["SearchGithub"]>>;

interface ReferenceSearchArgs<Filter> {
  readonly query: string;
  readonly filter: Filter;
}

// i18n-ignore: tagged error payload, never rendered
const REFRESH_COOLING_MESSAGE = "This provider is cooling down.";

export const useExternalReferences = () => {
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const permissions = useOrgPermissions();
  const workspace = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));
  const personal = useZeroQuery(() => queries.integrations.integrationConnections({}));
  queryClient.setQueryDefaults(["externalReferenceCooldown"], { gcTime: 86_400_000 });
  const scopeKey: ExternalReferenceAdapter["scopeKey"] = (provider = "linear") => {
    if (provider === "web" || provider === "reintersect" || provider === "integration") {
      return JSON.stringify([auth.orgId, auth.memberId, provider]);
    }

    const integrationProvider = INTEGRATION_PROVIDERS[provider];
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

  const searchOptions =
    <Filter, Result>(
      provider: "github" | "linear",
      queryKeyName: string,
      querySchema: Schema.Schema<string, string>,
      call: (
        client: IntegrationsRPCClient,
        args: ReferenceSearchArgs<Filter>,
      ) => Effect.Effect<Result, ReferenceSearchError>,
    ) =>
    (query: string, filter: Filter): CreateQueryOptions<Result, Error> => {
      const scope = scopeKey(provider);
      const normalizedQuery = query.trim();
      const options = eq.queryOptions({
        queryKey: [queryKeyName, scope, normalizedQuery, filter],
        queryFn: () =>
          Effect.gen(function* () {
            const client = yield* IntegrationsRPCClient;

            if (scope !== scopeKey(provider)) {
              // i18n-ignore: tagged error payload, never rendered
              return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
            }

            yield* checkCooldown(scope);
            const result = yield* call(client, { query: normalizedQuery, filter }).pipe(
              Effect.tapErrorTag("ExternalReferenceRateLimited", (error) =>
                recordCooldown({ scope, provider, error }),
              ),
            );

            if (scope !== scopeKey(provider)) {
              // i18n-ignore: tagged error payload, never rendered
              return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
            }

            return result;
          }),
      });

      return {
        queryKey: options.queryKey,
        queryFn: (context) =>
          Promise.resolve(options.queryFn(context)).catch(rethrowExternalReferenceFailure),
        enabled: Schema.is(querySchema)(normalizedQuery),
        staleTime: 30_000,
        gcTime: 120_000,
        retry: false,
        refetchOnWindowFocus: false,
      };
    };

  const linearSearchOptions = searchOptions(
    "linear",
    "linearIssueSearch",
    LinearIssueSearchQuery,
    (client, args: ReferenceSearchArgs<LinearIssueSearchFilter>) => client.SearchLinearIssues(args),
  );
  const githubSearchOptions = searchOptions(
    "github",
    "githubSearch",
    GithubSearchQuery,
    (client, args: ReferenceSearchArgs<GithubSearchFilter>) => client.SearchGithub(args),
  );

  const resolutions = Effect.runSync(
    Effect.cached(
      makeResolveCache(
        Effect.fn("externalReferences.resolve", { root: true })(function* ({
          orgId,
          scope,
          target,
        }: ResolveRequest) {
          const client = yield* IntegrationsRPCClient;

          if (orgId !== auth.orgId) {
            // i18n-ignore: tagged error payload, never rendered
            return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
          }

          const details = yield* client
            .ResolveExternalReference({ target })
            .pipe(
              Effect.tapErrorTag("ExternalReferenceRateLimited", (error) =>
                recordCooldown({ scope, provider: target.provider, error }),
              ),
            );

          if (orgId !== auth.orgId) {
            // i18n-ignore: tagged error payload, never rendered
            return yield* new ExternalReferenceDisconnected({ message: "Workspace changed." });
          }

          if (details.provider !== target.provider) {
            return yield* new ExternalReferenceUnavailable({
              // i18n-ignore: tagged error payload, never rendered
              message: "Unexpected reference provider.",
            });
          }

          return details;
        }),
      ),
    ),
  );

  const resolveReference: ExternalReferenceAdapter["resolve"] = (target) => {
    const scope = scopeKey(target.provider);
    const request = new ResolveRequest({ orgId: auth.orgId, scope, target });
    const options = eq.queryOptions({
      queryKey: ["externalReferenceResolve", request.cacheKey, target.url ?? null],
      queryFn: () =>
        Effect.gen(function* () {
          const cache = yield* resolutions;

          yield* checkCooldown(scope);
          const details = yield* cache.get(request);

          return referenceNavigationDetails(details, target.url);
        }),
    });

    return queryClient.fetchQuery({
      queryKey: options.queryKey,
      queryFn: (context) =>
        Promise.resolve(options.queryFn(context)).catch(rethrowExternalReferenceFailure),
      gcTime: 0,
      staleTime: 0,
      retry: false,
    });
  };

  const resolveCallShare: NonNullable<ExternalReferenceAdapter["resolveCallShare"]> = (url) =>
    ReintersectClientRuntime.runPromise(
      Effect.gen(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* client.ResolveCallShareLink({ url });
      }),
    );

  const resolvePublicLinkShare: NonNullable<ExternalReferenceAdapter["resolvePublicLinkShare"]> = (
    url,
  ) =>
    ReintersectClientRuntime.runPromise(
      Effect.gen(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* client.ResolvePublicLinkShare({ url });
      }),
    );

  const refreshes = new Map<string, Promise<void>>();

  const requestRefresh: NonNullable<ExternalReferenceAdapter["requestRefresh"]> = (target) => {
    const key = `${auth.orgId}:${externalRefOfTarget(target)}`;
    const inFlight = refreshes.get(key);

    if (inFlight) return inFlight;

    const scope = scopeKey(target.provider);
    const started = ReintersectClientRuntime.runPromise(
      Effect.gen(function* () {
        const client = yield* IntegrationsRPCClient;

        yield* checkCooldown(scope);
        const answer = yield* client.RefreshExternalReference({ target });

        if (answer.status !== "cooling" || answer.retryAt === null) return;

        yield* recordCooldown({
          scope,
          provider: target.provider,
          error: new ExternalReferenceRateLimited({
            message: REFRESH_COOLING_MESSAGE,
            retryAt: answer.retryAt.getTime(),
          }),
        });
      }).pipe(
        Effect.tapErrorTag("ExternalReferenceRateLimited", (error) =>
          recordCooldown({ scope, provider: target.provider, error }),
        ),
        Effect.catchTag("ExternalReferenceRateLimited", () => Effect.void),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not refresh an external reference", {
            cause,
            provider: target.provider,
          }),
        ),
        Effect.asVoid,
      ),
    ).finally(() => refreshes.delete(key));

    refreshes.set(key, started);

    return started;
  };

  setExternalReferenceAdapter({
    onReferenceInserted: ({ provider, source, display, method, url }) =>
      analytics.capture("external_reference_inserted", {
        provider,
        source,
        display,
        method,
        embed: embedOf(provider, url),
      }),
    onReferenceDisplayChanged: ({ provider, from, to, url }) =>
      analytics.capture("reference_display_changed", {
        provider,
        from,
        to,
        embed: embedOf(provider, url),
      }),
    onReferenceEmbedPlayed: ({ embed }) => analytics.capture("reference_embed_played", { embed }),
    onReferencePreviewOpened: ({ provider, surface }) =>
      analytics.capture("reference_preview_opened", { provider, opened_from: surface }),
    accountSettingsHref: (provider) =>
      provider === "linear" || provider === "github"
        ? resolve("/settings/agents/connectors")
        : undefined,
    settingsHref: () =>
      permissions.hasRole(["admin", "owner"])
        ? resolve("/settings/workspace/integrations")
        : undefined,
    searchQueryOptions: (query, filter = "all") => linearSearchOptions(query, filter),
    searchGithubQueryOptions: (query, filter = "all") => githubSearchOptions(query, filter),
    resolve: resolveReference,
    requestRefresh,
    scopeKey,
    appOrigins: APP_ORIGINS,
    parseAppUrl: (url) => parseReintersectReferenceUrl(url.href, { extraOrigins: APP_ORIGINS }),
    shareOrigins: SHARE_ORIGINS,
    resolveCallShare,
    resolvePublicLinkShare,
  });
};
