import type { ConnectRosterPageRow } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type { ChatRosterPeer, ChatRosterRun, ChatRosterStartRow } from "./types.ts";
import { getConnectRosterPageQuery, queries } from "@reintersect/zero";
import { Debounced } from "runed";
import { ROSTER_SKELETON_ROWS } from "./rosterPeers.ts";

const SEARCH_DEBOUNCE_MS = 200;

interface ChatRosterListOptions {
  readonly teamId: string;
  readonly peer: ChatRosterPeer;
}

class ChatRosterList {
  readonly #options: () => ChatRosterListOptions;

  #searchValue = $state("");
  #retryEpoch = $state(0);

  readonly #debounced = new Debounced(() => this.#searchValue, SEARCH_DEBOUNCE_MS);

  constructor(options: () => ChatRosterListOptions) {
    this.#options = options;
  }

  get searchValue() {
    return this.#searchValue;
  }

  set searchValue(value: string) {
    this.#searchValue = value;
  }

  get filtering() {
    return this.#searchValue.trim().length > 0;
  }

  get search() {
    return this.#debounced.current.trim();
  }

  get skeletonRows() {
    if (this.search.length > 0) return 0;

    return Math.min(this.#options().peer.rosterCount, ROSTER_SKELETON_ROWS);
  }

  get listContextParams() {
    return { ...this.#filters, retryEpoch: this.#retryEpoch };
  }

  get #filters() {
    const { teamId, peer } = this.#options();

    return { teamId, peerId: peer.id, search: this.search || undefined };
  }

  readonly total = (run: ChatRosterRun | undefined) => {
    if (run === undefined) return undefined;

    const loaded = run.loadedRows.length;

    if (this.search.length === 0) return Math.max(this.#options().peer.rosterCount, loaded);

    return run.provenStart && run.provenEnd ? loaded : undefined;
  };

  readonly getPageQuery: GetPageQuery<ConnectRosterPageRow, ChatRosterStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: getConnectRosterPageQuery({ ...this.#filters, dir, limit, start }),
  });

  readonly getSingleQuery: GetSingleQuery<ConnectRosterPageRow> = ({ id }) => ({
    query: queries.connect.rosterMember({ ...this.#filters, id }),
  });

  readonly toStartRow = ({ id, displayName }: ConnectRosterPageRow) => ({ id, displayName });

  readonly getRowKey = ({ id }: ConnectRosterPageRow) => id;

  readonly retry = () => {
    this.#retryEpoch += 1;
  };
}

export const useChatRosterList = (options: () => ChatRosterListOptions) =>
  new ChatRosterList(options);

export type { ChatRosterList };
