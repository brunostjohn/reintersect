import { APP_STREAM_LOG_STREAMS_MAX } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, pipe, String } from "effect";

export interface AppLogFilters {
  readonly streams: ReadonlyArray<string>;
  readonly query: string;
}

export type AppLogRouteParams = Partial<Record<"stream" | "q", string | string[]>>;

export const appLogFiltersFrom = ({ stream, q }: AppLogRouteParams): AppLogFilters => ({
  streams: pipe(
    stream === undefined ? [] : Array.ensure(stream),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.dedupe,
  ),
  query: q === undefined ? "" : (Array.ensure(q)[0] ?? ""),
});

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

export type AppLogQueryArgs = ReturnType<typeof appLogQueryArgs>;

export const isAppLogFiltered = (args: AppLogQueryArgs) =>
  args.streamIds !== undefined || args.search !== undefined;

export const appLogFilterKey = (args: AppLogQueryArgs) =>
  `${args.streamIds?.join(",") ?? ""}|${args.search ?? ""}`;

export type AppLogLoadState = "ready" | "loading" | "error" | "empty";

interface LoadStateOptions {
  readonly detailsType: string;
  readonly count: number;
}

export const appLogLoadState = ({ detailsType, count }: LoadStateOptions): AppLogLoadState => {
  if (count > 0) return "ready";
  if (detailsType === "error") return "error";

  return detailsType === "complete" ? "empty" : "loading";
};
