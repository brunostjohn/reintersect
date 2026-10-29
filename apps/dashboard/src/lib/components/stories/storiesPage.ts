import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryListView, StoryPageRow } from "@reintersect/zero";
import { StoryPhaseSchema } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Option, Schema } from "effect";
import { resolve } from "$app/paths";

export const STORIES_PAGE_SIZE = 50;

export const STORIES_FILTER_PARAM = "filter";

export const STORIES_QUERY_PARAM = "q";

export const STORIES_PHASE_PARAM = "phase";

export interface StoryStartRow {
  readonly id: string;
  readonly phaseRank: number;
  readonly lastActivityAt: number;
}

export interface StoriesListArgs {
  readonly view: StoryListView;
  readonly q: string | undefined;
  readonly phase?: StoryPhase | undefined;
}

interface StoriesPageQueryOptions extends StoriesListArgs {
  readonly dir: "forward" | "backward";
  readonly limit: number;
  readonly start: StoryStartRow | null;
}

interface StoryRowQueryOptions extends StoriesListArgs {
  readonly id: string;
}

export const getStoriesPageQuery = ({
  view,
  q,
  phase,
  dir,
  limit,
  start,
}: StoriesPageQueryOptions) =>
  queries.stories.page({
    view,
    ...(q === undefined ? {} : { q }),
    ...(phase === undefined ? {} : { phase }),
    dir,
    limit,
    start,
  });

export const getInitialStoriesPageQuery = (args: StoriesListArgs) =>
  getStoriesPageQuery({ ...args, dir: "backward", limit: STORIES_PAGE_SIZE, start: null });

export const getStoryRowQuery = ({ view, q, phase, id }: StoryRowQueryOptions) =>
  queries.stories.row({
    view,
    ...(q === undefined ? {} : { q }),
    ...(phase === undefined ? {} : { phase }),
    id,
  });

export const toStoryStartRow = ({
  id,
  phaseRank,
  lastActivityAt,
}: Pick<StoryPageRow, "id" | "phaseRank" | "lastActivityAt">) => ({
  id,
  phaseRank,
  lastActivityAt,
});

export const storiesSearchTerm = (raw: string) => {
  const term = raw.trim().slice(0, SEARCH_TERM_MAX_LENGTH).trim();

  return term.length > 0 ? term : undefined;
};

export const storiesEmptyKind = ({ view, q, phase }: StoriesListArgs) => {
  if (q !== undefined) return "noResults";
  if (phase !== undefined) return "filtered";
  if (view === "dismissed") return "dismissed";

  return "empty";
};

export const storiesFilterFrom = (params: URLSearchParams) =>
  params.get(STORIES_FILTER_PARAM) === "dismissed" ? "dismissed" : "live";

export const withStoriesFilter = (url: URL, view: StoryListView) => {
  const next = new URL(url);

  if (view === "dismissed") next.searchParams.set(STORIES_FILTER_PARAM, "dismissed");
  else next.searchParams.delete(STORIES_FILTER_PARAM);
  next.hash = "";

  return next;
};

const decodePhase = Schema.decodeUnknownOption(StoryPhaseSchema);

export const storiesPhaseFrom = (params: URLSearchParams) =>
  Option.getOrUndefined(decodePhase(params.get(STORIES_PHASE_PARAM)));

export const withStoriesPhase = (url: URL, phase: StoryPhase | undefined) => {
  const next = new URL(url);

  if (phase === undefined) next.searchParams.delete(STORIES_PHASE_PARAM);
  else next.searchParams.set(STORIES_PHASE_PARAM, phase);
  next.hash = "";

  return next;
};

export const storiesQueryFrom = (params: URLSearchParams) => params.get(STORIES_QUERY_PARAM) ?? "";

export const withStoriesQuery = (url: URL, query: string) => {
  const next = new URL(url);

  if (query.trim().length === 0) next.searchParams.delete(STORIES_QUERY_PARAM);
  else next.searchParams.set(STORIES_QUERY_PARAM, query);
  next.hash = "";

  return next;
};

export const storyPath = (storyId: string) => resolve("/(app)/stories/[id]", { id: storyId });
