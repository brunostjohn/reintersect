import type { CircleChatCardRow, queries } from "@reintersect/zero";
import type { CircleStatusOption } from "$lib/components/circleChat/types";
import { ConversationPhaseSchema } from "@reintersect/effect/schema";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, pipe, Schema, String } from "effect";
import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";

type ConversationsArgs = Parameters<typeof queries.circleChat.conversations>[0];

export type ConversationsTab = ConversationsArgs["tab"];

export type ConversationsDisplay = "list" | "table" | "board";

export const conversationsDisplayFrom = (params: URLSearchParams): ConversationsDisplay => {
  const display = params.get("display");

  return display === "board" || display === "list" ? display : "table";
};

export const conversationsDisplayUrl = (url: URL, display: ConversationsDisplay) => {
  const next = new URL(url);

  if (display !== "table") next.searchParams.set("display", display);
  else next.searchParams.delete("display");

  return next;
};

export type ConversationsEmptyKind = "circle" | Exclude<ConversationsTab, "all"> | "filtered";

export const CONVERSATIONS_TABS = [
  "all",
  "needsMe",
  "agentWorking",
  "doneSince",
] as const satisfies ReadonlyArray<ConversationsTab>;

export const CONVERSATIONS_PARAMS = {
  tab: "tab",
  status: "status",
  person: "person",
  query: "q",
  showUnengaged: "unengaged",
} as const;

const SHOW_UNENGAGED = "show";

export interface ConversationsFilters {
  readonly tab: ConversationsTab;
  readonly status: string | null;
  readonly person: string | null;
  readonly query: string;
  readonly showUnengaged: boolean;
}

export const NO_CONVERSATIONS_FILTERS: ConversationsFilters = {
  tab: "all",
  status: null,
  person: null,
  query: "",
  showUnengaged: false,
};

interface QueryArgsOptions {
  readonly teamId: string;
  readonly filters: ConversationsFilters;
  readonly since: number;
}

const isPhase = Schema.is(ConversationPhaseSchema);

const DAY_OFFSET_FROM_MONDAY = 6;

const tabFrom = (value: string | null) =>
  pipe(
    Array.findFirst(CONVERSATIONS_TABS, (tab) => tab === value),
    Option.getOrElse((): ConversationsTab => "all"),
  );

const presentOrNull = (value: string | null) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const conversationsFiltersFrom = (params: URLSearchParams): ConversationsFilters => ({
  tab: tabFrom(params.get(CONVERSATIONS_PARAMS.tab)),
  status: Option.getOrNull(presentOrNull(params.get(CONVERSATIONS_PARAMS.status))),
  person: Option.getOrNull(presentOrNull(params.get(CONVERSATIONS_PARAMS.person))),
  query: params.get(CONVERSATIONS_PARAMS.query) ?? "",
  showUnengaged: params.get(CONVERSATIONS_PARAMS.showUnengaged) === SHOW_UNENGAGED,
});

const setOrDelete = (params: URLSearchParams, key: string, value: string | null) => {
  if (value === null || value === "") params.delete(key);
  else params.set(key, value);
};

export const conversationsFiltersUrl = (url: URL, filters: ConversationsFilters) => {
  const next = new URL(url);

  setOrDelete(
    next.searchParams,
    CONVERSATIONS_PARAMS.tab,
    filters.tab === "all" ? null : filters.tab,
  );
  setOrDelete(next.searchParams, CONVERSATIONS_PARAMS.status, filters.status);
  setOrDelete(next.searchParams, CONVERSATIONS_PARAMS.person, filters.person);
  setOrDelete(next.searchParams, CONVERSATIONS_PARAMS.query, filters.query.trim());
  setOrDelete(
    next.searchParams,
    CONVERSATIONS_PARAMS.showUnengaged,
    filters.showUnengaged ? SHOW_UNENGAGED : null,
  );

  return next;
};

export const conversationsSearchTerm = (query: string) =>
  pipe(
    String.trim(query).slice(0, SEARCH_TERM_MAX_LENGTH),
    String.trim,
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const isConversationsFiltered = ({ status, person, query }: ConversationsFilters) =>
  status !== null || person !== null || conversationsSearchTerm(query) !== undefined;

export const conversationsEmptyKind = (filters: ConversationsFilters): ConversationsEmptyKind => {
  if (isConversationsFiltered(filters)) return "filtered";

  return filters.tab === "all" ? "circle" : filters.tab;
};

type EngagementSource = Pick<CircleChatCardRow, "engaged">;

interface UnengagedSplitOptions {
  readonly display: ConversationsDisplay;
  readonly filters: ConversationsFilters;
}

const isUnengaged = ({ engaged }: EngagementSource) => engaged === false;

export const unengagedSplit = <Row extends EngagementSource>(
  rows: ReadonlyArray<Row>,
  { display, filters }: UnengagedSplitOptions,
) => {
  if (
    display === "list" ||
    filters.tab === "needsMe" ||
    conversationsSearchTerm(filters.query) !== undefined
  ) {
    return { rows, unengagedCount: 0 };
  }

  const [engaged, unengaged] = Array.partition(rows, isUnengaged);

  return { rows: filters.showUnengaged ? rows : engaged, unengagedCount: unengaged.length };
};

export const startOfWeek = (now: number) => {
  const date = new Date(now);
  const sinceMonday = (date.getDay() + DAY_OFFSET_FROM_MONDAY) % 7;

  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday).getTime();
};

export const conversationsQueryArgs = ({ teamId, filters, since }: QueryArgsOptions) => {
  const { status, person, query, tab } = filters;
  const search = conversationsSearchTerm(query);

  return {
    teamId,
    tab,
    ...(tab === "doneSince" ? { since } : {}),
    ...(status !== null && isPhase(status) ? { phases: [status] } : {}),
    ...(status !== null && !isPhase(status) ? { circleStatusIds: [status] } : {}),
    ...(person === null ? {} : { participant: person }),
    ...(search === undefined ? {} : { search }),
  };
};

export const statusFilterLabel = (
  value: string | null,
  statuses: ReadonlyArray<CircleStatusOption>,
) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap((selected) =>
      pipe(
        Array.findFirst(statuses, (status) => status.id === selected),
        Option.flatMap(({ label }) => Option.fromNullable(label)),
        Option.orElse(() => Option.map(Option.liftPredicate(selected, isPhase), phaseLabel)),
      ),
    ),
    Option.getOrNull,
  );
