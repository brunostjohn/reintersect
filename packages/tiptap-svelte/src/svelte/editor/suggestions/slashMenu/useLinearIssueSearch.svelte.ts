import type { LinearIssueSearchFilter } from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { LinearIssueSearchQuery } from "@reintersect/effect/schema/externalReferences";
import { createQuery, skipToken } from "@tanstack/svelte-query";
import { Schema } from "effect";
import { Debounced } from "runed";
import { useReferenceCooldown } from "#svelte/nodes/externalReference/useReferenceCooldown.svelte.ts";

interface UseLinearIssueSearchOptions {
  adapter: () => ExternalReferenceAdapter;
  query: () => string;
  filter: () => LinearIssueSearchFilter;
}

export const useLinearIssueSearch = (options: UseLinearIssueSearchOptions) => {
  const normalizedQuery = $derived(options.query().trim());
  const validQuery = $derived(Schema.is(LinearIssueSearchQuery)(normalizedQuery));
  const debounced = new Debounced(() => normalizedQuery, 200);
  const query = createQuery(() => ({
    ...(options.adapter().searchQueryOptions?.(debounced.current, options.filter()) ?? {
      queryKey: ["linear-search-unavailable"],
      queryFn: skipToken,
    }),
    enabled: Schema.is(LinearIssueSearchQuery)(debounced.current),
  }));
  const errorTag = $derived(query.error && "_tag" in query.error ? query.error._tag : undefined);
  const cooldown = useReferenceCooldown(() => query.error);
  const accountMismatch = $derived(errorTag === "LinearAccountWorkspaceMismatch");
  const accountRequired = $derived(errorTag === "LinearAccountRequired" || accountMismatch);
  const disconnected = $derived(errorTag === "ExternalReferenceDisconnected");
  const denied = $derived(
    accountRequired ||
      disconnected ||
      errorTag === "ExternalReferenceWorkspaceMismatch" ||
      errorTag === "ExternalReferenceInvalidTarget" ||
      errorTag === "ExternalReferenceNotFound",
  );
  const mismatchedQuery = $derived(normalizedQuery !== debounced.current);
  const issues = $derived(
    !validQuery || mismatchedQuery || denied ? [] : (query.data?.issues ?? []),
  );
  const failure = $derived(query.isError && issues.length === 0 && !mismatchedQuery);

  return {
    query,
    cooldown,
    get current() {
      const recoveryHref = accountRequired
        ? options.adapter().linearAccountSettingsHref
        : options.adapter().linearWorkspaceSettingsHref;

      return {
        normalizedQuery,
        validQuery,
        errorTag,
        accountMismatch,
        accountRequired,
        disconnected,
        denied,
        mismatchedQuery,
        issues,
        failure,
        recoveryHref,
        waiting: mismatchedQuery || (query.isPending && !query.data),
        hasRecovery: failure && (accountRequired || disconnected) && recoveryHref !== undefined,
        refreshError: query.isRefetchError && issues.length > 0,
      };
    },
    retry: () => {
      if (!(cooldown.active || query.isFetching)) void query.refetch();
    },
  };
};
