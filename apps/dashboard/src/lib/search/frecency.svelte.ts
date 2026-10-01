import type { QueryResultType } from "@reintersect/database/zero";
import type { FrecencyData } from "@reintersect/frecency";
import type { queries } from "@reintersect/zero";
import type { ActionSearchResult, ResultKey, SearchResult } from "./types";
import { calculateFrecencyScore, subQueriesFor } from "@reintersect/frecency";
import { Array, Match, Record } from "effect";
import { resultKey } from "./types";
import {
  agentConversationResultOf,
  circleResultOf,
  decisionResultOf,
  decisionResultOfPost,
  fileResultOf,
  memberResultOf,
  postResultOf,
} from "./zeroInstant.svelte";

export type SearchRow = QueryResultType<typeof queries.searches>[number];

export type SearchHistoryRow = QueryResultType<typeof queries.searchHistory>[number] & {
  readonly selectedDecision?: { readonly postId: string } | undefined;
};

export interface RecentTarget<Row extends SearchHistoryRow = SearchRow> {
  key: ResultKey;
  row: Row;
}

export const FRECENCY_TIMESTAMPS_LIMIT = 10;
export const FRECENCY_RECENT_LIMIT = 100;

const withId = (kind: Parameters<typeof resultKey>[0], id: string | null | undefined) =>
  id ? resultKey(kind, id) : null;

export const targetKeyOf = (row: SearchHistoryRow): ResultKey | null =>
  Match.value(row.type).pipe(
    Match.when("post", () => withId("post", row.selectedPostId)),
    Match.when("circle", () => withId("circle", row.selectedCircleId)),
    Match.when("member", () => withId("member", row.selectedMemberId)),
    Match.when("decision", () =>
      withId("decision", row.selectedDecision?.postId ?? row.selectedPostId),
    ),
    Match.when("file", () => withId("file", row.selectedFileUploadId)),
    Match.when("agent_conversation", () =>
      withId("agentConversation", row.selectedAgentConversationId),
    ),
    Match.when("action", () => withId("action", row.selectedActionId)),
    Match.orElse(() => null),
  );

export const normalizeFrecencyQuery = (query: string) => query.trim().toLowerCase();

export const keyedRows = <Row extends SearchHistoryRow>(
  rows: readonly Row[],
): RecentTarget<Row>[] =>
  rows
    .flatMap((row) => {
      const key = targetKeyOf(row);

      return key ? [{ key, row }] : [];
    })
    .toSorted((a, b) => b.row.createdAt - a.row.createdAt);

const summarize = (targets: readonly RecentTarget<SearchHistoryRow>[]) => ({
  timesSelected: targets.length,
  selectedAt: targets.slice(0, FRECENCY_TIMESTAMPS_LIMIT).map(({ row }) => row.createdAt),
});

const byKey = <Row extends SearchHistoryRow>(targets: readonly RecentTarget<Row>[]) =>
  Array.groupBy(targets, ({ key }) => key);

export const buildFrecencyData = (
  targets: readonly RecentTarget<SearchHistoryRow>[],
): FrecencyData => {
  const byQuery = Array.groupBy(targets, ({ row }) => normalizeFrecencyQuery(row.query));
  const keyed = byKey(targets);

  return {
    queries: Record.map(byQuery, (selected) =>
      Object.entries(byKey(selected)).map(([id, picks]) => ({ id, ...summarize(picks) })),
    ),
    selections: Record.map(keyed, (picks) => ({
      ...summarize(picks),
      queries: Object.fromEntries(
        picks.map(({ row }) => [normalizeFrecencyQuery(row.query), true as const]),
      ),
    })),
    recentSelections: Object.keys(keyed).slice(0, FRECENCY_RECENT_LIMIT),
  };
};

export const recentResultOf = (
  { key, row }: RecentTarget,
  actions: readonly ActionSearchResult[],
): SearchResult | null =>
  Match.value(row.type).pipe(
    Match.when("post", () => (row.selectedPost ? postResultOf(row.selectedPost) : null)),
    Match.when("circle", () => (row.selectedCircle ? circleResultOf(row.selectedCircle) : null)),
    Match.when("member", () => (row.selectedMember ? memberResultOf(row.selectedMember) : null)),
    Match.when("decision", () => {
      if (row.selectedDecision) {
        const { post } = row.selectedDecision;
        if (!post) return null;

        return decisionResultOf({
          decision: row.selectedDecision,
          teamId: post.teamId,
          team: post.team,
        });
      }

      return row.selectedPost ? decisionResultOfPost(row.selectedPost) : null;
    }),
    Match.when("file", () =>
      row.selectedFileUpload ? fileResultOf(row.selectedFileUpload, row.selectedPost) : null,
    ),
    Match.when("agent_conversation", () =>
      row.selectedAgentConversation
        ? agentConversationResultOf(row.selectedAgentConversation)
        : null,
    ),
    Match.when("action", () => actions.find((action) => action.key === key) ?? null),
    Match.orElse(() => null),
  );

export const createFrecencyAdapter = <Row extends SearchHistoryRow>(rows: () => readonly Row[]) => {
  const targets = $derived(keyedRows(rows()));
  const data = $derived(buildFrecencyData(targets));
  const recent = $derived(Object.values(byKey(targets)).map(([latest]) => latest));

  return {
    scoreFor: (key: ResultKey, query: string) => {
      const searchQuery = normalizeFrecencyQuery(query);

      return calculateFrecencyScore({
        data,
        id: key,
        searchQuery: searchQuery || undefined,
        subQueries: subQueriesFor(data, searchQuery),
        now: Date.now(),
      });
    },
    recentTargets: (limit: number): RecentTarget<Row>[] => recent.slice(0, limit),
  };
};

export type FrecencyAdapter = ReturnType<typeof createFrecencyAdapter<SearchRow>>;
