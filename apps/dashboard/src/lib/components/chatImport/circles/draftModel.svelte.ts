import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CirclePlacement,
  CircleStats,
  CirclesDraftSource,
  DraftState,
  ThreadCircle,
} from "./types";
import { Array, Option, pipe } from "effect";
import { SvelteMap } from "svelte/reactivity";
import { circleStats } from "./channelEvidence";
import { draftChannelLabel } from "./channelKind";
import {
  CHANNEL_NAME_ORDER,
  circleAt,
  circleKeyOf,
  foldAt,
  placementKey,
  skippedAs,
} from "./circleDraftGroup";
import { DraftIndex } from "./draftIndex";
import { StampedMemo } from "./draftMemo";
import { draftProposal } from "./draftProposal";
import { splitThreads, threadCircleFor } from "./privateThreads";

const EMPTY_STATE: DraftState = {
  circles: new Map(),
  placements: new Map(),
  threadCircles: new Map(),
};

const sameOrder = (left: Iterable<string>, right: Iterable<string>) => {
  const leftKeys = Array.fromIterable(left);
  const rightKeys = Array.fromIterable(right);

  return (
    leftKeys.length === rightKeys.length &&
    Array.every(Array.zip(leftKeys, rightKeys), ([a, b]) => a === b)
  );
};

export class DraftModel {
  readonly #index = new DraftIndex();
  readonly #circles = new SvelteMap<string, CircleDraftGroup>();
  readonly #threadCircles = new SvelteMap<string, ThreadCircle>();
  readonly #lists = new StampedMemo<readonly CircleDraftChannel[]>();
  readonly #stats = new StampedMemo<CircleStats>();

  #rows = $state.raw<ReadonlyMap<string, CircleDraftChannel>>(new Map());
  #threads = $state.raw<readonly CircleDraftChannel[]>([]);
  #parents = $state.raw<ReadonlyMap<string, string>>(new Map());
  #proposal = $state.raw<DraftState>(EMPTY_STATE);
  #windowDays = $state(0);

  get rows() {
    return this.#rows;
  }

  get proposal() {
    return this.#proposal;
  }

  get windowDays() {
    return this.#windowDays;
  }

  get groups() {
    return Array.fromIterable(this.#circles.values());
  }

  get threads() {
    return this.#threads;
  }

  get threadCircles() {
    return Array.fromIterable(this.#threadCircles.entries());
  }

  thread = (id: string) => Array.findFirst(this.#threads, (thread) => thread.id === id);

  threadCircle = (id: string) => Option.fromNullable(this.#threadCircles.get(id));

  parentOf = ({ sourceParentId }: CircleDraftChannel) =>
    pipe(
      Option.fromNullable(sourceParentId),
      Option.flatMap((parentId) => Option.fromNullable(this.#parents.get(parentId))),
    );

  includeThread = (id: string) =>
    Option.match(
      Option.filter(this.thread(id), () => !this.#threadCircles.has(id)),
      {
        onNone: () => false,
        onSome: (thread) => {
          this.#threadCircles.set(id, threadCircleFor(thread));
          return true;
        },
      },
    );

  excludeThread = (id: string) => this.#threadCircles.delete(id);

  channel = (id: string) => Option.fromNullable(this.#rows.get(id));

  circle = (key: string) => Option.fromNullable(this.#circles.get(key));

  placementOf = (id: string) => this.#index.placementOf(id);

  isAt = (id: string, placement: CirclePlacement) => this.#index.isAt(id, placement);

  idsIn = (destination: CirclePlacement) => Array.fromIterable(this.#index.idsIn(destination));

  sizeOf = (destination: CirclePlacement) => this.#index.sizeOf(destination);

  included = (key: string) => this.#circles.get(key)?.included === true;

  channelsAt = (destination: CirclePlacement) =>
    this.#lists.read({
      key: placementKey(destination),
      stamp: this.#index.version(destination),
      compute: () =>
        pipe(
          Array.fromIterable(this.#index.idsIn(destination)),
          Array.filterMap((id) => Option.fromNullable(this.#rows.get(id))),
          Array.sort(CHANNEL_NAME_ORDER),
        ),
    });

  statsOf = (key: string) =>
    this.#stats.read({
      key,
      stamp: this.#index.version(circleAt(key)),
      compute: () => circleStats(this.channelsAt(circleAt(key))),
    });

  proposedPlacement = (id: string) => Option.fromNullable(this.#proposal.placements.get(id));

  stillProposed = (id: string) =>
    pipe(
      this.proposedPlacement(id),
      Option.filter((placement) => this.#index.isAt(id, placement)),
      Option.flatMap(circleKeyOf),
      Option.exists(this.included),
    );

  proposedSkip = (id: string) =>
    pipe(
      this.proposedPlacement(id),
      Option.flatMap((placement) =>
        placement.kind === "skipped" ? Option.some(placement.reason) : Option.none(),
      ),
      Option.getOrElse(() => "user" as const),
    );

  setCircle = (group: CircleDraftGroup) => {
    this.#circles.set(group.key, group);
  };

  deleteCircle = (key: string) => {
    this.#circles.delete(key);
  };

  relocate = (
    ids: Iterable<string>,
    placementFor: (channel: CircleDraftChannel) => CirclePlacement,
  ) => {
    const moves = Array.filterMap(Array.fromIterable(new Set(ids)), (id) =>
      pipe(
        this.channel(id),
        Option.map((channel) => ({ id, placement: placementFor(channel) })),
        Option.filter(({ placement }) => !this.#index.isAt(id, placement)),
      ),
    );
    const vacated = new Set(
      Array.filterMap(moves, ({ id }) =>
        pipe(
          this.#index.placementOf(id),
          Option.filter(({ kind }) => kind === "circle"),
          Option.flatMap(circleKeyOf),
        ),
      ),
    );

    for (const { id, placement } of moves) this.#index.place(id, placement);
    for (const key of vacated) this.#settleFolds(key);
    return moves.length > 0;
  };

  snapshot = (): DraftState => ({
    circles: new Map(this.#circles),
    placements: this.#index.snapshot(),
    threadCircles: new Map(this.#threadCircles),
  });

  restore = ({ circles, placements, threadCircles }: DraftState) => {
    if (!sameOrder(this.#circles.keys(), circles.keys())) this.#circles.clear();
    for (const group of circles.values()) this.#circles.set(group.key, group);
    for (const [id, placement] of placements) {
      if (this.#rows.has(id)) this.#index.place(id, placement);
    }
    this.#threadCircles.clear();
    for (const [id, circle] of threadCircles) this.#threadCircles.set(id, circle);
  };

  sync = (source: CirclesDraftSource, reseed: boolean) => {
    const proposal = draftProposal(source);
    const { channels, threads } = splitThreads(source.channels);

    this.#rows = new Map(Array.map(channels, (channel) => [channel.id, channel] as const));
    this.#threads = Array.sort(threads, CHANNEL_NAME_ORDER);
    this.#parents = new Map(
      Array.map(
        channels,
        (channel) => [channel.sourceChannelId, draftChannelLabel(channel)] as const,
      ),
    );
    this.#proposal = proposal;
    this.#windowDays = source.windowDays;
    for (const id of this.#index.ids()) {
      if (!this.#rows.has(id)) this.#index.remove(id);
    }

    for (const id of Array.fromIterable(this.#threadCircles.keys())) {
      if (!Array.some(threads, (thread) => thread.id === id)) this.#threadCircles.delete(id);
    }

    if (reseed) this.restore(proposal);
    else this.#placeArrivals(proposal.placements);
    this.#index.touchAll();
  };

  #settleFolds = (key: string) => {
    if (this.#index.sizeOf(circleAt(key)) > 0) return;

    for (const id of this.idsIn(foldAt(key))) this.#index.place(id, circleAt(key));
  };

  #placeArrivals = (placements: ReadonlyMap<string, CirclePlacement>) => {
    for (const [id, placement] of placements) {
      if (this.#index.has(id)) continue;

      const known = Option.match(circleKeyOf(placement), {
        onNone: () => true,
        onSome: (key) => this.#circles.has(key),
      });

      this.#index.place(id, known ? placement : skippedAs("user"));
    }
  };
}
