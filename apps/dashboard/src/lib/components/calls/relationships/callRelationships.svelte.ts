import type { CallRelationshipsSource } from "./types";
import { createQuery } from "@tanstack/svelte-query";
import { Option } from "effect";
import { getContext, setContext } from "svelte";
import { createMemberCallApi } from "$lib/components/calls/room/callApi";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { doorwayRelationship, guestCard } from "./relationshipModel";

const CALL_RELATIONSHIPS_KEY = Symbol("callRelationships");

const CALL_RELATIONSHIPS_STALE_MS = 60_000;

const GUEST_REFRESH_AFTER_MS = 15_000;

const memberRelationships: CallRelationshipsSource = (callId) =>
  createMemberCallApi({ callId }).relationships();

export interface CallRelationshipsOptions {
  readonly callId: () => string;
  readonly viewerMemberId: () => string | null;
  readonly enabled: () => boolean;
  readonly source?: CallRelationshipsSource;
}

export class CallRelationshipsStore {
  readonly #options: CallRelationshipsOptions;
  readonly #query;
  #doorway;

  constructor(options: CallRelationshipsOptions) {
    this.#options = options;
    this.#query = createQuery(() => ({
      queryKey: ["callRelationships", options.callId()],
      queryFn: () => (options.source ?? memberRelationships)(options.callId()),
      enabled: options.enabled(),
      staleTime: CALL_RELATIONSHIPS_STALE_MS,
      meta: UNPERSISTED_QUERY_META,
      refetchOnWindowFocus: false,
      retry: false,
    }));
    this.#doorway = $derived(
      Option.getOrNull(doorwayRelationship(this.#query.data?.relationships ?? [])),
    );
  }

  get callId() {
    return this.#options.callId();
  }

  get enabled() {
    return this.#options.enabled();
  }

  get doorway() {
    return this.#doorway;
  }

  get settled() {
    return !this.#query.isFetching && (this.#query.isSuccess || this.#query.isError);
  }

  guest = (identity: string) =>
    Option.getOrNull(
      guestCard({
        relationships: this.#query.data,
        identity,
        viewerMemberId: this.#options.viewerMemberId(),
      }),
    );

  refreshFor = (identity: string) => {
    const known = this.guest(identity) !== null;
    const recent = Date.now() - this.#query.dataUpdatedAt < GUEST_REFRESH_AFTER_MS;

    if (known || recent || this.#query.isFetching || !this.enabled) return;

    void this.#query.refetch();
  };
}

export const provideCallRelationships = (options: CallRelationshipsOptions) =>
  setContext(CALL_RELATIONSHIPS_KEY, new CallRelationshipsStore(options));

export const useCallRelationships = () =>
  getContext<CallRelationshipsStore | undefined>(CALL_RELATIONSHIPS_KEY);
