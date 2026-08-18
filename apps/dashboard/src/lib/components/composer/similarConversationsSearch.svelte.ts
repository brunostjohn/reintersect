import type { TiptapController } from "@reintersect/tiptap/svelte";
import type { AuthContext } from "$lib/components/authGuard/types";
import { Array, Schema } from "effect";
import { Meilisearch } from "meilisearch";
import { Debounced, resource, watch } from "runed";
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

  const titleDocument = title.derived((editor) => editor.state.doc);
  const contentDocument = content.derived((editor) => editor.state.doc);
  const currentDocuments = () => [titleDocument.current, contentDocument.current] as const;
  const debouncedDocuments = new Debounced<ReturnType<typeof currentDocuments> | null>(
    currentDocuments,
    SIMILAR_QUERY_DEBOUNCE_MS,
  );
  const queryText = $derived.by(() => {
    const documents = debouncedDocuments.current;
    if (!documents) return null;

    const [currentTitleDocument, currentContentDocument] = documents;
    return getSimilarQueryText({
      title: currentTitleDocument?.textContent ?? "",
      content: currentContentDocument?.textContent ?? "",
    });
  });
  let attemptedRequest = $state<SearchRequestIdentity | undefined>();
  let queryCount = $state(0);

  watch([() => titleDocument.current, () => contentDocument.current], () => {
    if (title.isBlank && content.isBlank) debouncedDocuments.setImmediately(null);
  });

  watch(
    () => title.isFocused,
    (titleIsFocused, wasTitleFocused) => {
      if (!titleIsFocused && wasTitleFocused && debouncedDocuments.pending)
        void debouncedDocuments.updateImmediately();
    },
    { lazy: true },
  );

  const search = resource(
    [
      () => debouncedDocuments.current,
      () => queryText,
      () => auth.meilisearchToken,
      () => auth.userId,
      () => auth.orgId,
      teamId,
      enabled,
    ],
    async (
      [documents, query, meilisearchToken, userId, orgId, selectedTeamId, isEnabled],
      _,
      { signal, data },
    ) => {
      // Keep whatever is already loaded instead of fetching (or wiping) while disabled.
      if (!isEnabled || debouncedDocuments.pending) return data ?? null;
      if (!(documents && query && meilisearchToken && userId && orgId)) return null;

      const request = {
        accessScope: meilisearchToken,
        orgId,
        query,
        teamId: selectedTeamId,
      };
      if (
        data?.accessScope === request.accessScope &&
        data.orgId === request.orgId &&
        data.query === request.query &&
        data.teamId === request.teamId
      ) {
        return data;
      }

      queryCount += 1;
      attemptedRequest = request;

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
    if (!(enabled() && queryText)) {
      return { outcome: "not_run", queryCount, resultCount: 0 } as const;
    }

    const { current } = search;
    const currentMatchesRequest =
      current?.accessScope === auth.meilisearchToken &&
      current.orgId === auth.orgId &&
      current.query === queryText &&
      current.teamId === teamId();

    if (currentMatchesRequest) {
      return {
        outcome: current.hits.length > 0 ? "results" : "no_results",
        queryCount,
        resultCount: current.hits.length,
      } as const;
    }

    if (refreshFailed) return { outcome: "failed", queryCount, resultCount: 0 } as const;

    return { outcome: "pending", queryCount, resultCount: 0 } as const;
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
