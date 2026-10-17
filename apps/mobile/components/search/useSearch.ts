import type { SearchHit, SearchScope } from "@/lib/meilisearch/types";
import { looksLikeQuestion } from "@reintersect/effect/clientUtils";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMeilisearchToken } from "@/hooks/useMeilisearchToken";
import { dev } from "@/lib/constants";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { multiSearch } from "@/lib/meilisearch/multiSearch";
import { buildSearchSections } from "@/lib/meilisearch/sections";
import { posthog } from "@/lib/posthog";

const SEARCH_DEBOUNCE_MS = 300;
const ANSWER_DWELL_MS = 1000;
const ANSWER_MAX_CHARS = 400;

const useFlag = (key: string) => {
  const result = useFeatureFlagResult(key, posthog);
  return dev || (result?.variant ?? result?.enabled) === true;
};

export const useSearchFeatures = () => {
  const agents = useFlag("agents");
  const memoryExtras = useFlag("memoryExtras");
  const calls = useFlag("calls");
  return { agents, answers: memoryExtras, gates: { agentChats: agents && memoryExtras, calls } };
};

type SearchFeatures = ReturnType<typeof useSearchFeatures>;

interface SearchResultsOptions {
  text: string;
  scope: SearchScope;
  gates: SearchFeatures["gates"];
}

export const useSearchResults = ({ text, scope, gates }: SearchResultsOptions) => {
  const token = useMeilisearchToken();
  const query = useDebouncedValue(text, SEARCH_DEBOUNCE_MS);
  const gateKey = `${gates.agentChats}:${gates.calls}`;
  const search = useQuery({
    enabled: token.activeMemberId !== undefined && token.token !== undefined && query.length > 0,
    placeholderData: (previousData: SearchHit[] | undefined, previousQuery) =>
      previousQuery?.queryKey[1] === token.activeMemberId &&
      previousQuery?.queryKey[2] === scope &&
      previousQuery?.queryKey[4] === gateKey
        ? previousData
        : undefined,
    queryKey: ["meilisearch", token.activeMemberId, scope, query, gateKey],
    queryFn: ({ signal }) => {
      if (token.token === undefined) throw new Error("Missing search token");
      return multiSearch({ query, scope, gates, signal, token: token.token });
    },
  });

  return {
    query,
    hits: search.data,
    sections: buildSearchSections(search.data),
    settled: search.isSuccess,
    isError: search.isError || token.isError,
    retry: () => {
      if (token.isError) void token.refetch();
      else void search.refetch();
    },
    memberId: token.activeMemberId,
  };
};

export const answersQuestion = (text: string) =>
  text.length > 0 && text.length <= ANSWER_MAX_CHARS && looksLikeQuestion(text);

interface SearchAnswerOptions {
  text: string;
  enabled: boolean;
  memberId: string | undefined;
}

export const useSearchAnswer = ({ text, enabled, memberId }: SearchAnswerOptions) => {
  const question = useDebouncedValue(text, ANSWER_DWELL_MS);
  const answer = useQuery({
    enabled: enabled && answersQuestion(question),
    queryKey: ["searchAnswer", memberId, question],
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) =>
          client.Search.searchAnswer({ payload: { query: question } }),
        ),
        { signal },
      ),
  });

  const current = enabled && question === text;

  return {
    question,
    answer: current && answer.data ? answer.data : undefined,
    failed: current && answer.isError,
    retry: () => void answer.refetch(),
  };
};
