import type { DraftModel } from "./draftModel.svelte";
import type {
  CircleDraftGroup,
  CircleLimitExcess,
  DraftCircle,
  DraftSummary,
  DraftThread,
  ShownSkipReason,
} from "./types";
import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { privateCircleAudience } from "@reintersect/zero/chatImport/privacy";
import { Array, Option, pipe } from "effect";
import {
  CHANNEL_NAME_ORDER,
  circleAt,
  foldAt,
  SKIP_REASON_ORDER,
  skippedAs,
} from "./circleDraftGroup";
import {
  effectiveVisibility,
  isExistingCircle,
  privateSourcesOf,
  unwidenedOf,
} from "./circlePrivacy";
import { circlesConfirmation, threadConfirmedCircle } from "./circlesConfirmation";
import { circlePrivateIds } from "./draftPrivacy";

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
  readonly #staying = $derived(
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
      staying: Array.reduce(
        SKIP_REASON_ORDER,
        0,
        (count, reason) => count + this.#leftByReason[reason],
      ),
      stayingByReason: this.#leftByReason,
    }),
  );
  readonly #threads = $derived.by(() =>
    Array.map(
      this.#model.threads,
      (channel): DraftThread => ({
        channel,
        parent: this.#model.parentOf(channel),
        circle: this.#model.threadCircle(channel.id),
      }),
    ),
  );
  readonly #threadCircles: number;
  readonly #excess: CircleLimitExcess;
  readonly #unnamed = $derived(
    Array.filter(this.#confirmed, ({ name }) => name.trim().length === 0).length,
  );
  readonly #valid = $derived(
    this.#unnamed === 0 && Array.every(this.#confirmed, ({ emoji }) => emoji.trim().length > 0),
  );

  constructor(model: DraftModel) {
    this.#model = model;
    this.#threadCircles = $derived(this.#model.threadCircles.length);
    this.#excess = $derived({
      circles: Math.max(0, this.#confirmed.length + this.#threadCircles - CHAT_IMPORT_GROUPS_MAX),
      folds: Math.max(0, this.#foldCount - CHAT_IMPORT_FOLDS_MAX),
    });
  }

  get circles() {
    return this.#circles;
  }

  get general() {
    return Array.findFirst(this.#circles, ({ isGeneral }) => isGeneral);
  }

  get generalToWiden() {
    return Option.filter(this.general, ({ unwidened }) => Array.isNonEmptyReadonlyArray(unwidened));
  }

  get privateIntoPublic() {
    return Array.filter(
      this.#circles,
      (circle) =>
        circle.included &&
        isExistingCircle(circle) &&
        circle.visibility === "public" &&
        Array.isNonEmptyReadonlyArray(circle.privateSources),
    );
  }

  get threads() {
    return this.#threads;
  }

  get folds() {
    return this.#folds;
  }

  get staying() {
    return this.#staying;
  }

  get summary() {
    return this.#summary;
  }

  get createCount() {
    return this.#summary.circles + this.#threadCircles;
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
    return this.#valid && this.privateIntoPublic.length === 0;
  }

  get confirmation() {
    return circlesConfirmation({
      circles: [
        ...Array.map(this.#confirmed, (circle) => ({
          circle,
          channelIds: Array.map(this.channelsIn(circle.key), ({ id }) => id),
          foldIds: Array.map(this.foldsIn(circle.key), ({ id }) => id),
          privateIds: circlePrivateIds(this.#model, circle.key),
        })),
        ...Array.map(this.#model.threadCircles, threadConfirmedCircle),
      ],
      channelIds: [
        ...Array.fromIterable(this.#model.rows.keys()),
        ...Array.map(this.#model.threads, ({ id }) => id),
      ],
    });
  }

  channel = (id: string) => this.#model.channel(id);

  circle = (key: string) => this.#model.circle(key);

  placementOf = (id: string) => this.#model.placementOf(id);

  channelsIn = (key: string) => this.#model.channelsAt(circleAt(key));

  foldsIn = (key: string) => this.#model.channelsAt(foldAt(key));

  peopleIn = (key: string) => this.#model.statsOf(key).memberCounts.size;

  unwidenedIn = (key: string) =>
    Option.match(this.#model.circle(key), {
      onNone: () => [],
      onSome: (group) =>
        unwidenedOf(group, privateSourcesOf(this.channelsIn(key), this.foldsIn(key))),
    });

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

    const folds = this.foldsIn(group.key);
    const privateSources = privateSourcesOf(channels, folds);
    const unwidened = unwidenedOf(group, privateSources);
    const visibility = effectiveVisibility(group, unwidened.length);

    return Option.some({
      ...group,
      visibility,
      channels,
      folds,
      people:
        visibility === "private"
          ? privateCircleAudience({
              widenedChannelIds: [...group.widened],
              sources: [...channels, ...folds],
            }).length
          : this.peopleIn(group.key),
      privateSources,
      unwidened,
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
