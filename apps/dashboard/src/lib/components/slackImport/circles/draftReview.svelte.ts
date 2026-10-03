import type { DraftModel } from "./draftModel.svelte";
import type { ChannelEvidence, CircleDraftChannel, CirclePlacement, ReviewMarks } from "./types";
import { Array, Option, pipe } from "effect";
import { SvelteSet } from "svelte/reactivity";
import { placedEvidence, skippedEvidence } from "./channelEvidence";
import { CHANNEL_NAME_ORDER } from "./circleDraftGroup";
import { searchChannelIds, searchIndex } from "./draftSearch";
import { leftOutPeopleChannel, suggestionKind } from "./draftSuggestions";
import { reviewCandidates, WORTH_A_LOOK_LIMIT } from "./worthALook";

const DAY_MS = 86_400_000;

const NO_EVIDENCE: ChannelEvidence = { kind: "none" };

const NO_MARKS: ReviewMarks = { accepted: new Set(), dismissed: new Set() };

export class DraftReview {
  readonly #model: DraftModel;
  readonly #accepted = new SvelteSet<string>();
  readonly #dismissed = new SvelteSet<string>();

  readonly #searchIndex = $derived.by(() => searchIndex(this.#model.rows.values()));
  readonly #candidates = $derived.by(() => reviewCandidates(this.#model.rows.values()));
  readonly #worthALook = $derived(
    Array.filter(
      this.#candidates,
      ({ id }) => !this.#accepted.has(id) && this.#model.stillProposed(id),
    ),
  );
  readonly #flagged = $derived(new Set(Array.map(this.#worthALook, ({ id }) => id)));
  readonly #suggestionCandidates = $derived.by(() => {
    const window = { nowMs: Date.now(), windowDays: this.#model.windowDays };

    return pipe(
      Array.fromIterable(this.#model.rows.values()),
      Array.sort(CHANNEL_NAME_ORDER),
      Array.filterMap((channel) =>
        Option.map(suggestionKind(channel, window), (kind) => ({ channel, kind })),
      ),
    );
  });
  readonly #peopleCandidates = $derived.by(() =>
    pipe(
      Array.fromIterable(this.#model.rows.values()),
      Array.filter((channel) =>
        Option.exists(this.#model.proposedPlacement(channel.id), (proposed) =>
          leftOutPeopleChannel(channel, proposed),
        ),
      ),
      Array.sort(CHANNEL_NAME_ORDER),
    ),
  );
  readonly #people = $derived(
    Array.filter(
      this.#peopleCandidates,
      ({ id }) =>
        !this.#dismissed.has(id) &&
        Option.exists(this.#model.placementOf(id), ({ kind }) => kind === "skipped"),
    ),
  );
  readonly #suggestions = $derived.by(() => {
    const [inactive, feeds] = Array.partition(
      Array.filter(
        this.#suggestionCandidates,
        ({ channel }) =>
          !this.#dismissed.has(channel.id) &&
          this.#model.stillProposed(channel.id) &&
          Option.exists(this.#model.placementOf(channel.id), ({ kind }) => kind === "circle"),
      ),
      ({ kind }) => kind === "feed",
    );

    return {
      inactive: Array.map(inactive, ({ channel }) => channel),
      feeds: Array.map(feeds, ({ channel }) => channel),
      people: this.#people,
    };
  });

  constructor(model: DraftModel) {
    this.#model = model;
  }

  get worthALook() {
    return {
      top: Array.take(this.#worthALook, WORTH_A_LOOK_LIMIT),
      all: this.#worthALook,
      total: this.#worthALook.length,
    };
  }

  get suggestions() {
    return this.#suggestions;
  }

  get marks() {
    return { accepted: new Set(this.#accepted), dismissed: new Set(this.#dismissed) };
  }

  isFlagged = (id: string) => this.#flagged.has(id);

  acceptLooksRight = (id: string) => {
    this.#accepted.add(id);
  };

  dismissSuggestions = () => {
    const { inactive, feeds } = this.#suggestions;

    for (const { id } of Array.appendAll(inactive, feeds)) this.#dismissed.add(id);
  };

  dismissPeople = () => {
    for (const { id } of this.#people) this.#dismissed.add(id);
  };

  restoreMarks = ({ accepted, dismissed }: ReviewMarks) => {
    this.#accepted.clear();
    this.#dismissed.clear();
    for (const id of accepted) this.#accepted.add(id);
    for (const id of dismissed) this.#dismissed.add(id);
  };

  clearMarks = () => this.restoreMarks(NO_MARKS);

  search = (query: string) =>
    Array.filterMap(searchChannelIds(this.#searchIndex, query), (id) =>
      Option.all({ channel: this.#model.channel(id), placement: this.#model.placementOf(id) }),
    );

  evidenceFor = (id: string) =>
    pipe(
      Option.all({ channel: this.#model.channel(id), placement: this.#model.placementOf(id) }),
      Option.match({
        onNone: () => NO_EVIDENCE,
        onSome: ({ channel, placement }) => this.#evidence(channel, placement),
      }),
    );

  #evidence = (channel: CircleDraftChannel, placement: CirclePlacement): ChannelEvidence => {
    if (placement.kind === "skipped") {
      const windowStartMs = Date.now() - this.#model.windowDays * DAY_MS;

      return skippedEvidence({ channel, reason: placement.reason, windowStartMs });
    }
    if (!this.#model.included(placement.key)) return { kind: "user" };
    if (channel.isGeneral) return { kind: "everyoneChannel" };

    const general = Option.exists(this.#model.circle(placement.key), ({ isGeneral }) => isGeneral);

    if (placement.kind === "circle" && !general && this.#model.sizeOf(placement) === 1) {
      return { kind: "ownCircle" };
    }

    return placedEvidence({
      channel,
      circleKey: placement.key,
      stats: this.#model.statsOf(placement.key),
      counted: placement.kind === "circle",
    });
  };
}
