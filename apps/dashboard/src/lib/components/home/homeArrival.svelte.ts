import type { HomeWindow, MemberActivityStateFields } from "@reintersect/effect/schema";
import {
  homeArrivalChangesAt,
  homeOnArrival,
  homeWindowFor,
  pendingAwayWindow,
} from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { ExpiryClock } from "$lib/presence/customStatus.svelte";

interface HomeStateRow {
  readonly lastActiveAt: number;
  readonly awayStartedAt?: number | null;
  readonly awayEndedAt?: number | null;
  readonly homeLookedAt?: number | null;
  readonly homeSinceAt?: number | null;
  readonly homeVisitStartedAt?: number | null;
  readonly caughtUpAt?: number | null;
}

const fieldsOf = (row: HomeStateRow): MemberActivityStateFields => ({
  lastActiveAt: row.lastActiveAt,
  awayStartedAt: row.awayStartedAt ?? null,
  awayEndedAt: row.awayEndedAt ?? null,
  homeLookedAt: row.homeLookedAt ?? null,
  homeSinceAt: row.homeSinceAt ?? null,
  homeVisitStartedAt: row.homeVisitStartedAt ?? null,
  caughtUpAt: row.caughtUpAt ?? null,
});

export class HomeArrival {
  readonly #state = useZeroQuery(() => queries.home.state());

  readonly #fields = $derived(this.#state.current ? fieldsOf(this.#state.current) : null);
  readonly #clock = new ExpiryClock(() => [
    Option.getOrNull(homeArrivalChangesAt(this.#fields, Date.now())),
  ]);
  readonly #arrival = $derived(homeOnArrival(this.#fields, this.#clock.now));

  readonly #settled = $derived(
    this.#state.current !== undefined || this.#state.complete || this.#state.error !== undefined,
  );
  #pinned: HomeWindow | null = null;

  readonly #window = $derived.by(() => {
    const next = homeWindowFor(this.#arrival, this.#clock.now);

    if (this.#pinned?.since !== next.since) this.#pinned = next;

    return this.#pinned;
  });
  readonly #since = $derived(this.#window.since);
  readonly #sinceArgs = $derived(this.#settled ? this.#window : undefined);

  readonly #awayWindow = $derived(Option.getOrNull(pendingAwayWindow(this.#arrival)));
  readonly #briefArgs = $derived(
    this.#awayWindow !== null && this.#awayWindow.endedAt === this.#fields?.awayEndedAt
      ? { windowEndedAt: this.#awayWindow.endedAt }
      : undefined,
  );

  get settled() {
    return this.#settled;
  }

  get error() {
    return this.#state.error;
  }

  get since() {
    return this.#since;
  }

  get sinceArgs() {
    return this.#sinceArgs;
  }

  get awayWindow() {
    return this.#awayWindow;
  }

  get briefArgs() {
    return this.#briefArgs;
  }

  refetch = () => this.#state.refetch();
}
