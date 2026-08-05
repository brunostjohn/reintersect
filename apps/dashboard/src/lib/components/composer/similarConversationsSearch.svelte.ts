import type { TiptapController } from "@reintersect/tiptap/svelte";
import type { AuthContext } from "$lib/components/authGuard/types";
import { Array, Schema } from "effect";
import { Meilisearch } from "meilisearch";
import { resource } from "runed";
import {
  buildSimilarConversationQueries,
  getSimilarQueryText,
  SIMILAR_CONVERSATIONS_LIMIT,
  SIMILAR_QUERY_DEBOUNCE_MS,
  SimilarConversationHitSchema,
} from "$lib/components/composer/similarConversationsQuery";
import { localRuntime, MEILISEARCH_URL } from "$lib/constants";

interface SimilarConversationsSearchOptions {
  title: TiptapController;
  content: TiptapController;
  teamId: () => string | undefined;
  enabled: () => boolean;
  auth: AuthContext;
}

interface SearchRequestIdentity {
  accessScope: string;
  orgId: string;
  query: string;
  teamId: string | undefined;
}

export const createSimilarConversationsSearch = (options: SimilarConversationsSearchOptions) => {
  const { title, content, teamId, enabled, auth } = options;

  const titleText = title.derived((editor) => editor.state.doc.textContent);
  const contentText = content.derived((editor) => editor.state.doc.textContent);
  const queryText = $derived(
    getSimilarQueryText({ title: titleText.current ?? "", content: contentText.current ?? "" }),
  );
  let attemptedRequest = $state<SearchRequestIdentity | undefined>();

  const search = resource(
    [
      () => queryText,
      () => auth.meilisearchToken,
      () => auth.userId,
      () => auth.orgId,
      teamId,
      enabled,
    ],
    async (
      [query, meilisearchToken, userId, orgId, selectedTeamId, isEnabled],
      _,
      { signal, data },
    ) => {
      // Keep whatever is already loaded instead of fetching (or wiping) while disabled.
      if (!isEnabled) return data ?? null;
      if (!query) return null;
      if (!meilisearchToken) return null;
      if (!userId) return null;
      if (!orgId) return null;

      attemptedRequest = {
        accessScope: meilisearchToken,
        orgId,
        query,
        teamId: selectedTeamId,
      };

      const meili = new Meilisearch({
        host: MEILISEARCH_URL,
        apiKey: meilisearchToken,
      });

      const results = await meili.multiSearch(
        {
          federation: { limit: SIMILAR_CONVERSATIONS_LIMIT },
          queries: buildSimilarConversationQueries({
            queryText: query,
            teamId: selectedTeamId,
            localRuntime,
          }),
        },
        {
          headers: { "X-MS-USER-ID": userId },
          signal,
        },
      );

      return {
        accessScope: meilisearchToken,
        hits: Array.filter(results.hits, Schema.is(SimilarConversationHitSchema)),
        orgId,
        query,
        teamId: selectedTeamId,
      };
    },
    {
      debounce: SIMILAR_QUERY_DEBOUNCE_MS,
      lazy: true,
    },
  );

  const hits = $derived.by(() => {
    if (!queryText) return [];
    const { current } = search;
    if (!current) return [];

    // Keep same-circle results visible while the next debounced search settles.
    return current.accessScope === auth.meilisearchToken &&
      current.orgId === auth.orgId &&
      current.teamId === teamId()
      ? current.hits
      : [];
  });
  const refreshFailed = $derived.by(() => {
    const request = attemptedRequest;
    const { current } = search;
    return Boolean(
      search.error &&
        queryText &&
        request &&
        current?.query !== queryText &&
        request.accessScope === auth.meilisearchToken &&
        request.orgId === auth.orgId &&
        request.query === queryText &&
        request.teamId === teamId(),
    );
  });
  const outcome = $derived.by(() => {
    if (!(enabled() && queryText)) return { outcome: "not_run", resultCount: 0 } as const;

    const { current } = search;
    const currentMatchesRequest =
      current?.accessScope === auth.meilisearchToken &&
      current.orgId === auth.orgId &&
      current.query === queryText &&
      current.teamId === teamId();

    if (currentMatchesRequest) {
      return {
        outcome: current.hits.length > 0 ? "results" : "no_results",
        resultCount: current.hits.length,
      } as const;
    }

    if (refreshFailed) return { outcome: "failed", resultCount: 0 } as const;

    return { outcome: "pending", resultCount: 0 } as const;
  });

  return {
    get outcome() {
      return outcome;
    },
    get refreshFailed() {
      return refreshFailed;
    },
    get hits() {
      return hits;
    },
  };
};
