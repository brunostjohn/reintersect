import { APP_STREAM_LOG_STREAMS_MAX } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, pipe, String } from "effect";

export const APP_LOG_PARAMS = {
  stream: "stream",
  query: "q",
} as const;

export interface AppLogFilters {
  readonly streams: ReadonlyArray<string>;
  readonly query: string;
}

export const NO_APP_LOG_FILTERS: AppLogFilters = { streams: [], query: "" };

export const appLogFiltersFrom = (params: URLSearchParams): AppLogFilters => ({
  streams: pipe(
    params.getAll(APP_LOG_PARAMS.stream),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.dedupe,
  ),
  query: params.get(APP_LOG_PARAMS.query) ?? "",
});

export const appLogFiltersUrl = (url: URL, { streams, query }: AppLogFilters) => {
  const next = new URL(url);
  const search = String.trim(query);

  next.searchParams.delete(APP_LOG_PARAMS.stream);
  for (const stream of streams) next.searchParams.append(APP_LOG_PARAMS.stream, stream);

  if (search === "") next.searchParams.delete(APP_LOG_PARAMS.query);
  else next.searchParams.set(APP_LOG_PARAMS.query, search);

  return next;
};

export const toggleAppLogStream = (filters: AppLogFilters, streamId: string): AppLogFilters => ({
  ...filters,
  streams: Array.contains(filters.streams, streamId)
    ? Array.filter(filters.streams, (id) => id !== streamId)
    : Array.append(filters.streams, streamId),
});

const searchTerm = (query: string) =>
  pipe(
    String.trim(query).slice(0, SEARCH_TERM_MAX_LENGTH),
    String.trim,
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrUndefined,
  );

interface QueryArgsOptions {
  readonly filters: AppLogFilters;
  readonly streamIds: ReadonlyArray<string>;
}

export const appLogQueryArgs = ({ filters, streamIds }: QueryArgsOptions) => {
  const known = new Set(streamIds);
  const chosen = pipe(
    filters.streams,
    Array.filter((id) => known.has(id)),
    Array.take(APP_STREAM_LOG_STREAMS_MAX),
  );
  const search = searchTerm(filters.query);

  return {
    ...(Array.isNonEmptyReadonlyArray(chosen) ? { streamIds: chosen } : {}),
    ...(search === undefined ? {} : { search }),
  };
};

export const isAppLogFiltered = (args: ReturnType<typeof appLogQueryArgs>) =>
  args.streamIds !== undefined || args.search !== undefined;
