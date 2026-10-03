import type { DraftModel } from "./draftModel.svelte";
import type { CircleDraftGroup, DraftCircle, DraftSummary, ShownSkipReason } from "./types";
import { SLACK_IMPORT_FOLDS_MAX, SLACK_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import {
  CHANNEL_NAME_ORDER,
  circleAt,
  foldAt,
  SKIP_REASON_ORDER,
  skippedAs,
} from "./circleDraftGroup";
import { circlesConfirmation } from "./circlesConfirmation";

export class DraftOverview {
  readonly #model: DraftModel;

  readonly #circles = $derived.by(() =>
    Array.filterMap(this.#model.groups, (group) => this.#circleView(group)),
  );
  readonly #folds = $derived(
    Array.filterMap(this.#circles, (circle) =>
      Array.match(circle.folds, {
        onEmpty: () => Option.none(),
        onNonEmpty: (channels) => Option.some({ circle, channels }),
      }),
    ),
  );
  readonly #confirmed = $derived.by(() =>
    Array.filter(
      this.#model.groups,
      ({ key, included }) => included && this.#model.sizeOf(circleAt(key)) > 0,
    ),
  );
  readonly #excluded = $derived.by(() =>
    Array.filter(this.#model.groups, ({ included }) => !included),
  );
  readonly #foldCount = $derived(
    Array.reduce(this.#confirmed, 0, (count, { key }) => count + this.#model.sizeOf(foldAt(key))),
  );
  readonly #leftByReason = $derived.by(() => {
    const left = (reason: ShownSkipReason) => this.#model.sizeOf(skippedAs(reason));
    const excluded = Array.reduce(
      this.#excluded,
      0,
      (count, { key }) =>
        count + this.#model.sizeOf(circleAt(key)) + this.#model.sizeOf(foldAt(key)),
    );

    return {
      archived: left("archived"),
      empty: left("empty"),
      botFeed: left("botFeed"),
      inactive: left("inactive"),
      user: left("user") + excluded,
    };
  });
  readonly #leftInSlack = $derived(
    Array.filterMap(SKIP_REASON_ORDER, (reason) =>
      pipe(
        this.#leftChannels(reason),
        Option.liftPredicate(Array.isNonEmptyReadonlyArray),
        Option.map((channels) => ({ reason, channels })),
      ),
    ),
  );
  readonly #summary = $derived.by(
    (): DraftSummary => ({
      channels: this.#model.rows.size,
      circles: Array.filter(this.#confirmed, ({ isGeneral }) => !isGeneral).length,
      conversations: this.#foldCount,
      leftInSlack: Array.reduce(
        SKIP_REASON_ORDER,
        0,
        (count, reason) => count + this.#leftByReason[reason],
      ),
      leftInSlackByReason: this.#leftByReason,
    }),
  );
  readonly #excess = $derived({
    circles: Math.max(0, this.#confirmed.length - SLACK_IMPORT_GROUPS_MAX),
    folds: Math.max(0, this.#foldCount - SLACK_IMPORT_FOLDS_MAX),
  });
  readonly #unnamed = $derived(
    Array.filter(this.#confirmed, ({ name }) => name.trim().length === 0).length,
  );
  readonly #valid = $derived(
    this.#unnamed === 0 && Array.every(this.#confirmed, ({ emoji }) => emoji.trim().length > 0),
  );

  constructor(model: DraftModel) {
    this.#model = model;
  }

  get circles() {
    return this.#circles;
  }

  get general() {
    return Array.findFirst(this.#circles, ({ isGeneral }) => isGeneral);
  }

  get folds() {
    return this.#folds;
  }

  get leftInSlack() {
    return this.#leftInSlack;
  }

  get summary() {
    return this.#summary;
  }

  get createCount() {
    return this.#summary.circles;
  }

  get excess() {
    return this.#excess;
  }

  get withinLimits() {
    return this.#excess.circles === 0 && this.#excess.folds === 0;
  }

  get unnamed() {
    return this.#unnamed;
  }

  get valid() {
    return this.#valid;
  }

  get confirmation() {
    return circlesConfirmation({
      circles: Array.map(this.#confirmed, (circle) => ({
        circle,
        channelIds: Array.map(this.channelsIn(circle.key), ({ id }) => id),
        foldIds: Array.map(this.foldsIn(circle.key), ({ id }) => id),
      })),
      channelIds: Array.fromIterable(this.#model.rows.keys()),
    });
  }

  channel = (id: string) => this.#model.channel(id);

  circle = (key: string) => this.#model.circle(key);

  placementOf = (id: string) => this.#model.placementOf(id);

  channelsIn = (key: string) => this.#model.channelsAt(circleAt(key));

  foldsIn = (key: string) => this.#model.channelsAt(foldAt(key));

  peopleIn = (key: string) => this.#model.statsOf(key).memberCounts.size;

  descriptionFor = (key: string) =>
    pipe(
      this.channelsIn(key),
      Array.flatMap(({ purpose, topic }) => [purpose.trim(), topic.trim()]),
      Array.findFirst((text) => text.length > 0),
    );

  #circleView = (group: CircleDraftGroup): Option.Option<DraftCircle> => {
    const channels = this.channelsIn(group.key);

    if (channels.length === 0 && !group.isGeneral && group.origin === "proposal") {
      return Option.none();
    }

    return Option.some({
      ...group,
      channels,
      folds: this.foldsIn(group.key),
      people: this.peopleIn(group.key),
    });
  };

  #leftChannels = (reason: ShownSkipReason) => {
    const skipped = this.#model.channelsAt(skippedAs(reason));

    if (reason !== "user" || this.#excluded.length === 0) return skipped;

    return Array.sort(
      Array.appendAll(
        skipped,
        Array.flatMap(this.#excluded, ({ key }) => [...this.channelsIn(key), ...this.foldsIn(key)]),
      ),
      CHANNEL_NAME_ORDER,
    );
  };
}
