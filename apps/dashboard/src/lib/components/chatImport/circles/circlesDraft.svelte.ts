import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleKind,
  CirclesDraftSource,
  CircleVisibility,
  DraftUndoStep,
  ExistingCircle,
  NewCircleOptions,
  ReviewMarks,
} from "./types";
import { Array, Option, Order, pipe } from "effect";
import { untrack } from "svelte";
import { sharedMemberCount } from "./channelEvidence";
import { asNewCircle, intoExistingCircle } from "./circleDestination";
import {
  CIRCLE_NAME_MAX_LENGTH,
  circleAt,
  circleKeyOf,
  foldAt,
  newCircleGroup,
  skippedAs,
  suggestedCircleName,
} from "./circleDraftGroup";
import { DraftModel } from "./draftModel.svelte";
import { DraftOverview } from "./draftOverview.svelte";
import { visibilityChange, widenedCircle } from "./draftPrivacy";
import { DraftReview } from "./draftReview.svelte";
import { DraftSelection } from "./draftSelection";

interface CircleFit {
  readonly key: string;
  readonly shared: number;
  readonly size: number;
}

const FIT_ORDER = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ shared }: CircleFit) => shared),
  Order.mapInput(Order.reverse(Order.number), ({ size }: CircleFit) => size),
);

export class CirclesDraft {
  readonly #model = new DraftModel();

  readonly selection = new DraftSelection();
  readonly overview = new DraftOverview(this.#model);
  readonly review = new DraftReview(this.#model);

  #undo = $state.raw<Option.Option<DraftUndoStep>>(Option.none());
  #dirty = $state(false);

  constructor(source: () => CirclesDraftSource) {
    $effect.pre(() => {
      const next = $state.snapshot(source());

      untrack(() => {
        this.#model.sync(next, !this.#dirty);
        if (!this.#dirty) this.#undo = Option.none();
      });
    });
  }

  get dirty() {
    return this.#dirty;
  }

  sharedPeople = (id: string, key: string) =>
    Option.match(this.#model.channel(id), {
      onNone: () => 0,
      onSome: ({ memberSourceIds }) =>
        sharedMemberCount(this.#model.statsOf(key).memberCounts, memberSourceIds),
    });

  canFold = (id: string, key: string) => {
    const own = circleAt(key);

    return (
      Option.exists(this.#model.channel(id), ({ isGeneral }) => !isGeneral) &&
      Option.isSome(this.#model.circle(key)) &&
      this.#model.sizeOf(own) > (this.#model.isAt(id, own) ? 1 : 0)
    );
  };

  moveChannels = (ids: Iterable<string>, key: string) =>
    this.#edit(
      () =>
        Option.isSome(this.#model.circle(key)) && this.#model.relocate(ids, () => circleAt(key)),
    );

  foldChannel = (id: string, key: string) =>
    this.#edit(() => this.canFold(id, key) && this.#model.relocate([id], () => foldAt(key)));

  leaveBehind = (ids: Iterable<string>) =>
    this.#edit(() =>
      this.#model.relocate(ids, ({ id }) => skippedAs(this.#model.proposedSkip(id))),
    );

  bringBack = (id: string, target?: string) =>
    Option.match(this.#model.channel(id), {
      onNone: () => false,
      onSome: (channel) =>
        target === undefined
          ? this.#edit(() => this.#returnToBestFit(channel))
          : this.moveChannels([id], target),
    });

  bringBackPeople = () => {
    const { people } = this.review.suggestions;

    return this.#edit(() =>
      Array.reduce(people, false, (moved, channel) => this.#returnToBestFit(channel) || moved),
    );
  };

  createCircle = (ids: Iterable<string>, name: string) => {
    const channels = Array.filterMap(Array.fromIterable(ids), (id) => this.#model.channel(id));

    if (!Array.isNonEmptyReadonlyArray(channels)) return Option.none();

    const group = newCircleGroup(
      name.trim() || suggestedCircleName(Array.headNonEmpty(channels).name),
    );

    this.#edit(() => this.#fill(group, channels));
    return Option.some(group.key);
  };

  addCircle = ({ name, emoji, visibility }: NewCircleOptions) => {
    const group = { ...newCircleGroup(name), emoji, visibility };

    this.#edit(() => {
      this.#model.setCircle(group);
      return true;
    });
    return group.key;
  };

  removeCircle = (key: string) =>
    this.#edit(() =>
      pipe(
        this.#model.circle(key),
        Option.filter(({ isGeneral }) => !isGeneral),
        Option.filter(
          () => this.#model.sizeOf(circleAt(key)) + this.#model.sizeOf(foldAt(key)) === 0,
        ),
        Option.match({
          onNone: () => false,
          onSome: () => {
            this.#model.deleteCircle(key);
            return true;
          },
        }),
      ),
    );

  placementInto = (id: string, key: string) =>
    Option.exists(this.#model.placementOf(id), ({ kind }) => kind === "fold") &&
    this.canFold(id, key)
      ? foldAt(key)
      : circleAt(key);

  canPlaceInto = (ids: readonly string[], key: string) =>
    this.#model.included(key) &&
    Array.some(
      ids,
      (id) =>
        Option.isSome(this.#model.channel(id)) &&
        !this.#model.isAt(id, this.placementInto(id, key)),
    );

  placeInto = (ids: readonly string[], key: string) =>
    this.#edit(
      () =>
        this.#model.included(key) &&
        this.#model.relocate(ids, ({ id }) => this.placementInto(id, key)),
    );

  canFoldInPlace = (ids: readonly string[]) =>
    Array.some(ids, (id) => Option.exists(this.#ownCircleOf(id), (key) => this.canFold(id, key)));

  foldInPlace = (ids: readonly string[]) =>
    this.#edit(() =>
      Array.reduce(ids, false, (folded, id) =>
        Option.match(this.#ownCircleOf(id), {
          onNone: () => folded,
          onSome: (key) =>
            (this.canFold(id, key) && this.#model.relocate([id], () => foldAt(key))) || folded,
        }),
      ),
    );

  canLeave = (ids: readonly string[]) =>
    Array.some(ids, (id) =>
      pipe(
        this.#model.placementOf(id),
        Option.flatMap(circleKeyOf),
        Option.exists(this.#model.included),
      ),
    );

  mergeCircle = (fromKey: string, intoKey: string) =>
    this.#edit(() => {
      const mergeable =
        fromKey !== intoKey &&
        Option.exists(this.#model.circle(fromKey), ({ isGeneral }) => !isGeneral) &&
        Option.isSome(this.#model.circle(intoKey));

      if (!mergeable) return false;

      this.#model.relocate(this.#model.idsIn(foldAt(fromKey)), () => foldAt(intoKey));
      this.#model.relocate(this.#model.idsIn(circleAt(fromKey)), () => circleAt(intoKey));
      this.#model.deleteCircle(fromKey);
      return true;
    });

  setIncluded = (key: string, included: boolean) =>
    this.#edit(() =>
      pipe(
        this.#model.circle(key),
        Option.filter((group) => group.included !== included),
        Option.filter((group) => included || !group.isGeneral),
        Option.match({
          onNone: () => false,
          onSome: (group) => {
            this.#model.setCircle({ ...group, included });
            return true;
          },
        }),
      ),
    );

  setVisibility = (key: string, visibility: CircleVisibility) =>
    this.#edit(() => this.#apply(visibilityChange({ model: this.#model, key, visibility })));

  widen = (key: string) => this.#edit(() => this.#apply(widenedCircle(this.#model, key)));

  setKind = (key: string, kind: CircleKind) =>
    this.#edit(() =>
      this.#apply(
        pipe(
          this.#model.circle(key),
          Option.filter((group) => group.existingTeamId === null && group.kind !== kind),
          Option.map((group) => ({ ...group, kind })),
        ),
      ),
    );

  setDestination = (key: string, destination: Option.Option<ExistingCircle>) =>
    this.#edit(() =>
      this.#apply(
        pipe(
          this.#model.circle(key),
          Option.filter(({ isGeneral }) => !isGeneral),
          Option.flatMap((group) =>
            Option.match(destination, {
              onNone: () => asNewCircle(group),
              onSome: (circle) => intoExistingCircle(group, circle),
            }),
          ),
        ),
      ),
    );

  bringThreadOver = (id: string) => this.#edit(() => this.#model.includeThread(id));

  leaveThreadOut = (id: string) => this.#edit(() => this.#model.excludeThread(id));

  rename = (key: string, name: string) => {
    this.#updateCircle(key, (group) => ({ ...group, name: name.slice(0, CIRCLE_NAME_MAX_LENGTH) }));
  };

  setEmoji = (key: string, emoji: string) => {
    this.#updateCircle(key, (group) => ({ ...group, emoji }));
  };

  acceptSuggestions = () => {
    const { inactive, feeds } = this.review.suggestions;

    return this.#edit(() => {
      const leftInactive = this.#model.relocate(
        Array.map(inactive, ({ id }) => id),
        () => skippedAs("inactive"),
      );
      const leftFeeds = this.#model.relocate(
        Array.map(feeds, ({ id }) => id),
        () => skippedAs("botFeed"),
      );

      return leftInactive || leftFeeds;
    });
  };

  resetToProposal = () => {
    const { marks } = this.review;

    return this.#edit(() => {
      this.#model.restore(this.#model.proposal);
      this.review.clearMarks();
      return true;
    }, Option.some(marks));
  };

  undo = () =>
    Option.match(this.#undo, {
      onNone: () => false,
      onSome: ({ state, marks }) => {
        this.#model.restore(state);
        Option.map(marks, this.review.restoreMarks);
        this.#undo = Option.none();
        return true;
      },
    });

  #apply = (change: Option.Option<CircleDraftGroup>) =>
    Option.match(change, {
      onNone: () => false,
      onSome: (group) => {
        this.#model.setCircle(group);
        return true;
      },
    });

  #fill = (group: CircleDraftGroup, channels: readonly CircleDraftChannel[]) => {
    this.#model.setCircle(group);
    return this.#model.relocate(
      Array.map(channels, ({ id }) => id),
      () => circleAt(group.key),
    );
  };

  #ownCircleOf = (id: string) =>
    pipe(
      this.#model.placementOf(id),
      Option.filter(({ kind }) => kind === "circle"),
      Option.flatMap(circleKeyOf),
      Option.filter(this.#model.included),
    );

  #returnToBestFit = (channel: CircleDraftChannel) =>
    Option.match(this.#bestFit(channel), {
      onNone: () => this.#fill(newCircleGroup(suggestedCircleName(channel.name)), [channel]),
      onSome: (placement) => this.#model.relocate([channel.id], () => placement),
    });

  #bestFit = (channel: CircleDraftChannel) =>
    pipe(
      this.#model.proposedPlacement(channel.id),
      Option.filter((placement) => Option.exists(circleKeyOf(placement), this.#model.included)),
      Option.map((placement) =>
        placement.kind === "fold" && !this.canFold(channel.id, placement.key)
          ? circleAt(placement.key)
          : placement,
      ),
      Option.orElse(() => this.#mostShared(channel)),
      Option.orElse(() =>
        pipe(
          this.overview.general,
          Option.orElse(() =>
            Array.head(Array.filter(this.overview.circles, ({ included }) => included)),
          ),
          Option.map(({ key }) => circleAt(key)),
        ),
      ),
    );

  #mostShared = (channel: CircleDraftChannel) =>
    pipe(
      this.overview.circles,
      Array.filter(({ included, isGeneral }) => included && !isGeneral),
      Array.map(
        ({ key, channels }): CircleFit => ({
          key,
          size: channels.length,
          shared: this.sharedPeople(channel.id, key),
        }),
      ),
      Array.filter(({ shared }) => shared > 0),
      Array.sort(FIT_ORDER),
      Array.head,
      Option.map(({ key }) => circleAt(key)),
    );

  #updateCircle = (key: string, update: (group: CircleDraftGroup) => CircleDraftGroup) => {
    const group = Option.filter(this.#model.circle(key), ({ isGeneral }) => !isGeneral);

    if (Option.isNone(group)) return;

    this.#dirty = true;
    this.#model.setCircle(update(group.value));
    this.#undo = Option.map(this.#undo, (step) =>
      pipe(
        Option.fromNullable(step.state.circles.get(key)),
        Option.match({
          onNone: () => step,
          onSome: (saved) => ({
            ...step,
            state: { ...step.state, circles: new Map(step.state.circles).set(key, update(saved)) },
          }),
        }),
      ),
    );
  };

  #edit = (change: () => boolean, marks: Option.Option<ReviewMarks> = Option.none()) => {
    const state = this.#model.snapshot();

    if (!change()) return false;

    this.#undo = Option.some({ state, marks });
    this.#dirty = true;
    return true;
  };
}
