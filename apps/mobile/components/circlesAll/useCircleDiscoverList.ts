import type { CircleDiscoverRow } from "@reintersect/zero";
import type { CircleEntry, CirclesAllMembership } from "./types";
import type { CircleSignals } from "./useCircleSignals";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CIRCLES_DISCOVER_PAGE_SIZE, queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option } from "effect";
import { useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { discoverPageQuery, discoverSince } from "./circlesAllPrefetch";
import { discoverInfoByTeam, rowLine } from "./circlesAllRows";

const SEARCH_DEBOUNCE_MS = 250;

interface HeldRows {
  readonly rows: ReadonlyArray<CircleDiscoverRow>;
  readonly settled: boolean;
}

const UNSETTLED: HeldRows = { rows: [], settled: false };

const NO_ROWS: ReadonlyArray<CircleDiscoverRow> = [];

interface CircleDiscoverListOptions {
  readonly circles: CircleSignals;
  readonly query: string;
  readonly enabled: boolean;
}

export const useCircleDiscoverList = ({ circles, query, enabled }: CircleDiscoverListOptions) => {
  const [since] = useState(() => discoverSince(Date.now()));
  const [held, setHeld] = useState(UNSETTLED);
  const [expanded, setExpanded] = useState(false);
  const search = useDebouncedValue(
    query.trim().slice(0, SEARCH_TERM_MAX_LENGTH),
    SEARCH_DEBOUNCE_MS,
  );
  const [people] = useQuery(enabled && queries.people.myPeople());
  const page = useGrowPagination({
    pageSize: CIRCLES_DISCOVER_PAGE_SIZE,
    query: (limit) =>
      enabled &&
      discoverPageQuery({ search: search || undefined, since, signals: circles.signals, limit }),
  });
  const rows = page.rows ?? NO_ROWS;
  const loading = page.details.type === "unknown" && rows.length === 0;
  const failed = enabled && page.details.type === "error";

  if (enabled && !loading && held.rows !== rows) setHeld({ rows, settled: true });

  const view = loading ? held : { rows, settled: true };
  const shownRows = enabled ? view.rows : [];
  const knownMemberIds = new Set(
    Array.filterMap(people ?? [], ({ id, fromChatMessages }) =>
      fromChatMessages == null ? Option.none() : Option.some(id),
    ),
  );

  const entryOf = (row: CircleDiscoverRow) =>
    Option.fromNullable(row.team).pipe(
      Option.flatMap((team) =>
        Option.flatMap(Option.fromNullable(team.teamMembers), (mine) => {
          const membership: CirclesAllMembership = { ...mine, team: { ...team, head: row } };

          return Option.map(
            Array.head(circles.signalsOf([membership])),
            (signal): CircleEntry => ({
              signal,
              line: rowLine(
                signal,
                discoverInfoByTeam({ participants: team.conversationMembers, knownMemberIds }).get(
                  team.id,
                ),
              ),
            }),
          );
        }),
      ),
    );

  const countLabel = () => {
    if (shownRows.length === 0) return null;
    if ((expanded && page.exhausted) || shownRows.length < CIRCLES_DISCOVER_PAGE_SIZE) {
      return String(shownRows.length);
    }

    return m.common_counts_capped({ count: CIRCLES_DISCOVER_PAGE_SIZE - 1 });
  };

  const requestMore = () => {
    if (expanded) page.requestMore();
  };

  const retry = () => {
    if (page.details.type === "error") page.details.retry();
  };

  return {
    entries: Array.filterMap(shownRows, entryOf),
    pending: enabled && !view.settled,
    failed,
    shown: shownRows.length > 0 || failed,
    count: countLabel(),
    expanded,
    expand: () => setExpanded(true),
    growing: expanded && page.growing,
    requestMore,
    retry,
  };
};

export type CircleDiscoverList = ReturnType<typeof useCircleDiscoverList>;
