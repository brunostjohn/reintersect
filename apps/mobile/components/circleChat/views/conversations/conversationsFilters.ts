import type { queries } from "@reintersect/zero";
import type { CircleStatusOption } from "@/components/chat/model/cardTypes";
import { ConversationPhaseSchema, LOOP_PHASES } from "@reintersect/effect/schema";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, pipe, Schema, String } from "effect";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";

type ConversationsArgs = Parameters<typeof queries.circleChat.conversations>[0];

export type ConversationsTab = ConversationsArgs["tab"];

export type ConversationsEmptyKind = "circle" | Exclude<ConversationsTab, "all"> | "filtered";

export const CONVERSATIONS_TABS = [
  "all",
  "needsMe",
  "agentWorking",
  "doneSince",
] as const satisfies ReadonlyArray<ConversationsTab>;

export interface ConversationsFilters {
  readonly tab: ConversationsTab;
  readonly status: string | null;
  readonly person: string | null;
  readonly query: string;
}

export const NO_CONVERSATIONS_FILTERS: ConversationsFilters = {
  tab: "all",
  status: null,
  person: null,
  query: "",
};

type RouteParam = string | string[];

export type ConversationsRouteParams = Partial<Record<"tab" | "status" | "person", RouteParam>>;

interface QueryArgsOptions {
  readonly teamId: string;
  readonly filters: ConversationsFilters;
  readonly since: number;
}

const isPhase = Schema.is(ConversationPhaseSchema);

const DAY_OFFSET_FROM_MONDAY = 6;

const firstParam = (value: RouteParam | undefined) => Array.head(Array.ensure<string>(value ?? []));

const tabFrom = (value: RouteParam | undefined) =>
  pipe(
    firstParam(value),
    Option.flatMap((param) => Array.findFirst(CONVERSATIONS_TABS, (tab) => tab === param)),
    Option.getOrElse((): ConversationsTab => "all"),
  );

const presentOrNull = (value: RouteParam | undefined) =>
  pipe(
    firstParam(value),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrNull,
  );

export const conversationsFiltersFrom = (params: ConversationsRouteParams) => ({
  tab: tabFrom(params.tab),
  status: presentOrNull(params.status),
  person: presentOrNull(params.person),
});

export const conversationsRouteParams = ({ tab, status, person }: ConversationsFilters) => ({
  tab: tab === "all" ? undefined : tab,
  status: status ?? undefined,
  person: person ?? undefined,
});

export const conversationsSearchTerm = (query: string) =>
  pipe(
    String.trim(query).slice(0, SEARCH_TERM_MAX_LENGTH),
    String.trim,
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const isConversationsFiltered = ({ status, person, query }: ConversationsFilters) =>
  status !== null || person !== null || conversationsSearchTerm(query) !== undefined;

export const conversationsFilterCount = ({ status, person }: ConversationsFilters) =>
  Number(status !== null) + Number(person !== null);

export const conversationsEmptyKind = (filters: ConversationsFilters): ConversationsEmptyKind => {
  if (isConversationsFiltered(filters)) return "filtered";

  return filters.tab === "all" ? "circle" : filters.tab;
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

export const conversationsListArgs = (options: QueryArgsOptions) => ({
  ...conversationsQueryArgs(options),
  dir: "backward" as const,
});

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

export const statusFilterGroups = (statuses: ReadonlyArray<CircleStatusOption>) => {
  const active = Array.filter(statuses, (status) => status.state === "active");

  return Array.map(LOOP_PHASES, (phase) => ({
    phase,
    statuses: Array.filter(active, (status) => status.phase === phase && status.id !== null),
  }));
};
