import type { ReintersectRosterPageRow } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type {
  ReintersectRosterOptions,
  ReintersectRosterRun,
  ReintersectRosterStartRow,
} from "./reintersectRosterTypes.ts";
import { queries } from "@reintersect/zero";
import { Debounced } from "runed";
import { ROSTER_SKELETON_ROWS } from "./rosterPeers.ts";
import { useReintersectRosterCount } from "./useReintersectRosterCount.svelte";

const SEARCH_DEBOUNCE_MS = 200;

class ReintersectRosterList {
  readonly #options: () => ReintersectRosterOptions;
  readonly #count: ReturnType<typeof useReintersectRosterCount>;

  #searchValue = $state("");
  #retryEpoch = $state(0);

  readonly #debounced = new Debounced(() => this.#searchValue, SEARCH_DEBOUNCE_MS);

  constructor(options: () => ReintersectRosterOptions) {
    this.#options = options;
    this.#count = useReintersectRosterCount(options);
  }

  get count() {
    return this.#count.current;
  }

  get searchValue() {
    return this.#searchValue;
  }

  set searchValue(value: string) {
    this.#searchValue = value;
  }

  get search() {
    return this.#debounced.current.trim();
  }

  get skeletonRows() {
    return Math.min(this.count?.value ?? ROSTER_SKELETON_ROWS, ROSTER_SKELETON_ROWS);
  }

  get #filters() {
    const { teamId, peer } = this.#options();

    return { teamId, peerId: peer.id, search: this.search || undefined };
  }

  get listContextParams() {
    return { ...this.#filters, retryEpoch: this.#retryEpoch };
  }

  readonly total = (run: ReintersectRosterRun | undefined) => {
    if (run === undefined) return undefined;
    if (run.provenStart && run.provenEnd) return run.loadedRows.length;

    const { count } = this;

    if (this.search.length > 0 || count === undefined || count.capped) return undefined;

    return run.loadedRows.length > count.value ? undefined : count.value;
  };

  readonly getPageQuery: GetPageQuery<ReintersectRosterPageRow, ReintersectRosterStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: queries.connect.reintersectRosterPage({ ...this.#filters, dir, limit, start }),
  });

  readonly getSingleQuery: GetSingleQuery<ReintersectRosterPageRow> = ({ id }) => ({
    query: queries.connect.reintersectRosterMember({ ...this.#filters, id }),
  });

  readonly toStartRow = ({ id, displayName }: ReintersectRosterPageRow) => ({ id, displayName });

  readonly getRowKey = ({ id }: ReintersectRosterPageRow) => id;

  readonly retry = () => {
    this.#retryEpoch += 1;
  };
}

export const useReintersectRosterList = (options: () => ReintersectRosterOptions) =>
  new ReintersectRosterList(options);

export type { ReintersectRosterList };
