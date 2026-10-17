import type { CircleDiscoverRow } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery, ZeroVirtualListController } from "$lib/components/zero";
import type { CircleSignalsState } from "./circleSignals.svelte";
import type { CirclesAllMembership } from "./types";
import {
  CIRCLE_DISCOVER_EXCLUDE_MAX,
  CIRCLES_DISCOVER_PAGE_SIZE,
  getCirclesDiscoverPageQuery,
  queries,
} from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option } from "effect";
import { Debounced } from "runed";
import { useZeroQuery } from "$lib/components/zero";
import { discoverSince } from "./circleDiscover.svelte";
import { peeksNeedingYou } from "./circleRanking";
import { discoverInfoByTeam, rowLine } from "./circlesAllRows";

const DISCOVER_TTL = "5m";
const SEARCH_DEBOUNCE_MS = 250;

interface DiscoverStartRow {
  readonly id: string;
  readonly latestActivityId: string | null;
  readonly createdAt: number;
}

interface CircleDiscoverListOptions {
  readonly circles: CircleSignalsState;
  readonly query: string;
  readonly enabled: boolean;
}

interface HeldRows {
  readonly rows: ReadonlyArray<CircleDiscoverRow>;
  readonly settled: boolean;
}

class CircleDiscoverList {
  readonly #options: () => CircleDiscoverListOptions;
  readonly #since = discoverSince(Date.now());
  readonly #search: Debounced<string>;
  readonly #preview;
  readonly #people;

  #held: HeldRows = { rows: [], settled: false };
  #retryEpoch = $state(0);

  expanded = $state(false);
  controller = $state.raw<ZeroVirtualListController<CircleDiscoverRow, DiscoverStartRow>>();

  readonly #enabled = $derived.by(() => this.#options().enabled);
  readonly #excludeTeamIds = $derived.by(() =>
    Array.take(peeksNeedingYou(this.#options().circles.signals), CIRCLE_DISCOVER_EXCLUDE_MAX),
  );
  readonly #filters = $derived.by(() => ({
    search: this.#search.current || undefined,
    since: this.#since,
    excludeTeamIds: Array.isNonEmptyReadonlyArray(this.#excludeTeamIds)
      ? this.#excludeTeamIds
      : undefined,
  }));
  readonly #view = $derived.by(() => {
    if (this.#preview.loading) return this.#held;

    this.#held = { rows: this.#preview.current ?? [], settled: true };
    return this.#held;
  });
  readonly #knownMemberIds = $derived.by(
    () =>
      new Set(
        Array.map(
          Array.filter(
            this.#people.current ?? [],
            ({ fromChatMessages }) => fromChatMessages != null,
          ),
          ({ id }) => id,
        ),
      ),
  );
  readonly #signals = $derived(
    Array.filterMap(
      this.expanded && this.controller ? this.controller.loadedRows : this.#view.rows,
      (row) => Option.map(this.#entry(row), ({ signal }) => signal),
    ),
  );

  constructor(options: () => CircleDiscoverListOptions) {
    this.#options = options;
    this.#search = new Debounced(
      () => options().query.trim().slice(0, SEARCH_TERM_MAX_LENGTH),
      SEARCH_DEBOUNCE_MS,
    );
    this.#preview = useZeroQuery(
      () =>
        this.#enabled
          ? getCirclesDiscoverPageQuery({
              ...this.#filters,
              dir: "backward",
              limit: CIRCLES_DISCOVER_PAGE_SIZE,
              start: null,
            })
          : undefined,
      { ttl: DISCOVER_TTL },
    );
    this.#people = useZeroQuery(() => (this.#enabled ? queries.people.myPeople() : undefined));
  }

  get rows() {
    return this.#view.rows;
  }

  get pending() {
    return !this.#view.settled;
  }

  get error() {
    return this.#preview.error;
  }

  get shown() {
    return this.#view.rows.length > 0 || this.error !== undefined;
  }

  get signals() {
    return this.#signals;
  }

  get count() {
    const run = this.expanded ? this.controller : undefined;
    const { length } = this.#view.rows;

    if (run?.provenStart && run.provenEnd) return String(run.loadedRows.length);
    if (length < CIRCLES_DISCOVER_PAGE_SIZE) return String(length);

    return `${CIRCLES_DISCOVER_PAGE_SIZE - 1}+`;
  }

  get listContextParams() {
    return { ...this.#filters, retryEpoch: this.#retryEpoch };
  }

  #entry({ team, ...head }: CircleDiscoverRow) {
    return Option.fromNullable(team).pipe(
      Option.flatMap(({ teamMembers, conversationMembers, ...circle }) =>
        Option.flatMap(Option.fromNullable(teamMembers), (mine) => {
          const membership: CirclesAllMembership = { ...mine, team: { ...circle, head } };

          return Option.map(
            Array.head(this.#options().circles.signalsOf([membership])),
            (signal) => ({ signal, participants: conversationMembers }),
          );
        }),
      ),
      Option.map(({ signal, participants }) => ({
        signal,
        line: rowLine(
          signal,
          discoverInfoByTeam({ participants, knownMemberIds: this.#knownMemberIds }).get(head.id),
        ),
      })),
    );
  }

  entryOf = (row: CircleDiscoverRow) => Option.getOrUndefined(this.#entry(row));

  getPageQuery: GetPageQuery<CircleDiscoverRow, DiscoverStartRow> = ({ limit, start, dir }) => ({
    query: getCirclesDiscoverPageQuery({ ...this.#filters, dir, limit, start }),
    options: { ttl: DISCOVER_TTL },
  });

  getSingleQuery: GetSingleQuery<CircleDiscoverRow> = ({ id }) => ({
    query: queries.circles.discoverRow({ ...this.#filters, teamId: id }),
    options: { ttl: DISCOVER_TTL },
  });

  toStartRow = ({ id, latestActivityId, createdAt }: CircleDiscoverRow) => ({
    id,
    latestActivityId,
    createdAt,
  });

  getRowKey = ({ id }: CircleDiscoverRow) => id;

  expand = () => {
    this.expanded = true;
  };

  retry = () => {
    this.#retryEpoch += 1;
    this.#preview.refetch();
  };
}

export const useCircleDiscoverList = (options: () => CircleDiscoverListOptions) =>
  new CircleDiscoverList(options);

export type { CircleDiscoverList };
