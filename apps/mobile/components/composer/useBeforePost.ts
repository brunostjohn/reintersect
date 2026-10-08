import type { DraftText, SimilarConversationHit } from "./beforePostQuery";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Array, Effect, Schema } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMeilisearchToken } from "@/hooks/useMeilisearchToken";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { federatedSearch } from "@/lib/meilisearch/multiSearch";
import { useMyMemberId } from "@/lib/member";
import { posthog } from "@/lib/posthog";
import {
  BEFORE_POST_IDLE_MS,
  BEFORE_POST_TITLE_OVERLAP,
  canonicalDraftTitle,
  SIMILAR_CONVERSATIONS_LIMIT,
  SimilarConversationHitSchema,
  settledQueryText,
  shouldRefetchSettled,
  similarConversationQueries,
  similarQueryText,
  tokenOverlap,
} from "./beforePostQuery";

const DECISION_LIMIT = 3;
const OWNER_LIMIT = 2;
const NO_HITS: readonly SimilarConversationHit[] = [];

const decodeHit = Schema.decodeUnknownOption(SimilarConversationHitSchema);

interface BeforePostSearchOptions extends DraftText {
  readonly teamId: string | undefined;
  readonly enabled: boolean;
}

const useSimilarConversations = ({ title, content, teamId, enabled }: BeforePostSearchOptions) => {
  const { activeMemberId, token } = useMeilisearchToken();
  const queryText = useDebouncedValue(similarQueryText({ content, title }), BEFORE_POST_IDLE_MS);
  const teamKey = teamId ?? null;
  const search = useQuery({
    enabled: enabled && token !== undefined && activeMemberId !== undefined && queryText !== null,
    placeholderData: (previous: readonly SimilarConversationHit[] | undefined, previousQuery) =>
      previousQuery?.queryKey[1] === activeMemberId && previousQuery?.queryKey[2] === teamKey
        ? previous
        : undefined,
    queryKey: ["similarConversations", activeMemberId, teamKey, queryText],
    queryFn: async ({ signal }) => {
      if (token === undefined || queryText === null) return NO_HITS;
      const hits = await federatedSearch({
        limit: SIMILAR_CONVERSATIONS_LIMIT,
        queries: similarConversationQueries({ localRuntime: dev, queryText, teamId }),
        signal,
        token,
      });
      return Array.filterMap(hits, (hit) => decodeHit(hit));
    },
  });

  return enabled && queryText !== null ? (search.data ?? NO_HITS) : NO_HITS;
};

interface SettledRequest {
  readonly query: string;
  readonly title: string;
}

const useSettledDecisions = ({
  title,
  content,
  enabled,
}: Omit<BeforePostSearchOptions, "teamId">) => {
  const flag = useFeatureFlagResult("memoryExtras", posthog);
  const allowed = enabled && (dev || (flag?.variant ?? flag?.enabled) === true);
  const activeMemberId = useMyMemberId();
  const idleQuery = useDebouncedValue(
    allowed ? settledQueryText({ content, title }) : null,
    BEFORE_POST_IDLE_MS,
  );
  const [committed, setCommitted] = useState<SettledRequest | null>(null);

  if (idleQuery !== null && shouldRefetchSettled(committed?.query ?? null, idleQuery)) {
    setCommitted({ query: idleQuery, title: canonicalDraftTitle(title) });
  }

  const settled = useQuery({
    enabled: allowed && committed !== null,
    placeholderData: keepPreviousData,
    queryKey: ["searchSettled", activeMemberId, committed?.query],
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) =>
          client.Search.searchSettled({ payload: { query: committed?.query ?? "" } }),
        ).pipe(Effect.map((result) => result ?? null)),
        { signal },
      ),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const answer = settled.data;
  const relevant =
    allowed &&
    committed !== null &&
    tokenOverlap(committed.title, canonicalDraftTitle(title)) >= BEFORE_POST_TITLE_OVERLAP;

  return {
    decisions: relevant && answer ? answer.decisions.slice(0, DECISION_LIMIT) : [],
    owners: relevant && answer ? answer.owners.slice(0, OWNER_LIMIT) : [],
    query: committed?.query ?? "",
  };
};

export const useBeforePost = (options: BeforePostSearchOptions) => {
  const similar = useSimilarConversations(options);
  const { decisions, owners, query } = useSettledDecisions(options);
  const reportedHitIds = useRef(new Set<string>());
  const reportedQueries = useRef(new Set<string>());

  useEffect(() => {
    const fresh = similar.filter((hit) => !reportedHitIds.current.has(hit.id));
    if (fresh.length === 0) return;

    for (const hit of fresh) reportedHitIds.current.add(hit.id);
    captureMobileEvent("similar_conversations_shown", {
      best_ranking_score: Math.max(...fresh.map((hit) => hit._rankingScore)),
      newly_shown_count: fresh.length,
      result_count: similar.length,
      target_circle_id: options.teamId,
    });
  }, [similar, options.teamId]);

  useEffect(() => {
    if (decisions.length + owners.length === 0 || reportedQueries.current.has(query)) return;

    reportedQueries.current.add(query);
    captureMobileEvent("before_post_shown", {
      decision_count: decisions.length,
      owner_count: owners.length,
      target_circle_id: options.teamId,
    });
  }, [decisions.length, owners.length, query, options.teamId]);

  return {
    decisions,
    owners,
    similar,
    visible: similar.length + decisions.length + owners.length > 0,
  };
};

export type BeforePost = ReturnType<typeof useBeforePost>;
