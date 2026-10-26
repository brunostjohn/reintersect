import { homeSinceEvents, queries } from "@reintersect/zero";
import { Array } from "effect";
import { activityEntryOf } from "$lib/components/activity/activityEntry";
import { useZeroQuery } from "$lib/components/zero";
import { HomeArrival } from "./homeArrival.svelte";
import { briefGroupsOf, briefSentencesOf, homeCirclesOf, sinceLineOf } from "./homeLines";
import { aroundCirclesOf, type HeldRiver, holdRiverRows, riverGroupsOf } from "./homeRiver";

export type HomeStatus = "loading" | "ready" | "error";

interface ReadState {
  readonly complete: boolean;
  readonly incompleteWithData: boolean;
  readonly error: unknown;
}

const hasSettled = ({ complete, incompleteWithData, error }: ReadState) =>
  complete || incompleteWithData || error !== undefined;

export class HomeData {
  readonly now = Date.now();

  readonly #arrival = new HomeArrival();

  readonly awayWindow = $derived(this.#arrival.awayWindow);
  readonly since = $derived(this.#arrival.since);

  readonly #brief = useZeroQuery(() =>
    this.#arrival.briefArgs ? queries.home.brief(this.#arrival.briefArgs) : undefined,
  );
  readonly #statusChanges = useZeroQuery(() =>
    this.#arrival.sinceArgs ? queries.home.sinceStatusChanges(this.#arrival.sinceArgs) : undefined,
  );
  readonly #agentRuns = useZeroQuery(() =>
    this.#arrival.sinceArgs ? queries.home.sinceAgentRuns(this.#arrival.sinceArgs) : undefined,
  );
  readonly #river = useZeroQuery(() =>
    this.#arrival.sinceArgs ? queries.home.riverItems(this.#arrival.sinceArgs) : undefined,
  );
  readonly #around = useZeroQuery(() =>
    this.#arrival.sinceArgs ? queries.home.aroundCircles(this.#arrival.sinceArgs) : undefined,
  );
  readonly #needsYou = useZeroQuery(() => queries.activity.openRequestCount());

  readonly #firstPaintSettled = $derived.by(
    () =>
      this.#arrival.settled &&
      Array.every(
        [this.#statusChanges, this.#agentRuns, this.#river, this.#around, this.#needsYou],
        hasSettled,
      ) &&
      (this.#arrival.briefArgs === undefined || hasSettled(this.#brief)),
  );
  #painted = $state(false);

  readonly #circles = $derived(
    homeCirclesOf([
      ...Array.map(this.#around.current ?? [], ({ team }) => team),
      ...Array.map(this.#statusChanges.current ?? [], ({ team }) => team),
    ]),
  );

  readonly brief = $derived(this.#brief.current ?? null);
  readonly briefReady = $derived(this.brief?.status === "ready");
  readonly briefGroups = $derived(
    this.brief !== null && this.briefReady
      ? briefGroupsOf(briefSentencesOf(this.brief.sentences), this.#circles)
      : [],
  );
  readonly briefSentenceCount = $derived(
    this.briefGroups.reduce((total, group) => total + group.lines.length, 0),
  );
  readonly showsBrief = $derived(
    this.awayWindow !== null && !(this.briefReady && this.briefSentenceCount === 0),
  );

  readonly sinceLines = $derived(
    Array.map(
      homeSinceEvents({
        statusChanges: this.#statusChanges.current ?? [],
        agentRuns: this.#agentRuns.current ?? [],
        since: this.since,
      }),
      (event) => sinceLineOf(event, this.#circles),
    ),
  );

  readonly needsYou = $derived(this.#needsYou.current?.length ?? 0);
  #heldRiver = $state.raw<HeldRiver | null>(null);

  readonly #riverHold = $derived(
    holdRiverRows({
      held: this.#heldRiver,
      since: this.since,
      rows: this.#river.current ?? [],
      complete: this.#river.complete,
    }),
  );
  readonly #riverRows = $derived(this.#riverHold.rows);

  readonly riverGroups = $derived(
    riverGroupsOf(Array.map(this.#riverRows, activityEntryOf), this.now),
  );
  readonly around = $derived(aroundCirclesOf(this.#around.current ?? []));

  readonly status: HomeStatus = $derived.by(() => {
    if (this.#arrival.error !== undefined || this.#river.error !== undefined) return "error";

    return this.#painted || this.#firstPaintSettled ? "ready" : "loading";
  });

  constructor() {
    $effect.pre(() => {
      const { held } = this.#riverHold;

      if (held !== this.#heldRiver) this.#heldRiver = held;
    });
    $effect(() => {
      if (this.#firstPaintSettled) this.#painted = true;
    });
  }

  retry = () => {
    this.#arrival.refetch();
    this.#river.refetch();
    this.#statusChanges.refetch();
    this.#agentRuns.refetch();
    this.#around.refetch();
    this.#brief.refetch();
  };
}
