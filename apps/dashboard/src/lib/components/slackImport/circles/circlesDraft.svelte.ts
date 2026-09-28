import type { CirclesConfirmation } from "$lib/components/slackImport/types";
import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleFold,
  CirclePlacement,
  CirclesDraftSource,
  ConfirmedGroup,
  FoldOptions,
  ShownSkipReason,
  SkippedChannelGroup,
} from "./types";
import { Array, HashSet, Option, pipe, Record } from "effect";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import {
  CHANNEL_NAME_ORDER,
  CIRCLE_NAME_MAX_LENGTH,
  draftGroup,
  OWN_KEY_PREFIX,
  ownDraftGroup,
  SKIP_REASON_ORDER,
  seedPlacement,
  uniqueSlug,
} from "./circleDraftGroup";

export class CirclesDraft {
  readonly #assignment = new SvelteMap<string, CirclePlacement | null>();

  #groups = $state<readonly CircleDraftGroup[]>([]);
  #channels = $state.raw<readonly CircleDraftChannel[]>([]);
  #dirty = $state(false);

  readonly #groupKeys = $derived(HashSet.fromIterable(Array.map(this.#groups, ({ key }) => key)));
  readonly #ownKeys = $derived(
    HashSet.fromIterable(
      Array.filterMap(this.#channels, ({ id }) =>
        pipe(
          Option.fromNullable(this.#assigned(id)),
          Option.filter(({ kind }) => kind === "group"),
          Option.map(({ key }) => key),
        ),
      ),
    ),
  );
  readonly #channelsByKey = $derived(
    Array.groupBy(this.#channels, (channel) => this.#keyOf(channel.id) ?? ""),
  );
  readonly #visibleGroups = $derived(
    Array.filter(
      this.#groups,
      (group) => group.isGeneral || Record.has(this.#channelsByKey, group.key),
    ),
  );
  readonly #included = $derived(
    Array.filter(
      this.#visibleGroups,
      (group) => group.included && Record.has(this.#channelsByKey, group.key),
    ),
  );
  readonly #skipped = $derived(
    Array.filter(this.#channels, (channel) => this.#placementOf(channel.id) === null),
  );
  readonly #foldedByKey = $derived(
    Array.groupBy(
      Array.filter(this.#channels, ({ id }) => this.#placementOf(id)?.kind === "fold"),
      ({ id }) => this.#placementOf(id)?.key ?? "",
    ),
  );
  readonly #folds = $derived(
    Array.flatMap(this.#groups, (group) =>
      pipe(
        Record.get(this.#foldedByKey, group.key),
        Option.match({ onNone: () => [], onSome: Array.sort(CHANNEL_NAME_ORDER) }),
        Array.map((channel): CircleFold => ({ channel, group })),
      ),
    ),
  );
  readonly #skippedByReason = $derived(
    Array.filterMap(SKIP_REASON_ORDER, (reason) =>
      pipe(
        Array.filter(this.#skipped, (channel) => this.skipReasonOf(channel) === reason),
        Option.liftPredicate(Array.isNonEmptyReadonlyArray),
        Option.map((channels): SkippedChannelGroup => ({ reason, channels })),
      ),
    ),
  );
  readonly #valid = $derived(Array.every(this.#included, (group) => group.name.trim().length > 0));

  constructor(source: () => CirclesDraftSource) {
    $effect.pre(() => {
      const next = $state.snapshot(source());

      untrack(() => this.#seed(next));
    });
  }

  get groups() {
    return this.#visibleGroups;
  }

  get included() {
    return this.#included;
  }

  get skipped() {
    return this.#skipped;
  }

  get folds() {
    return this.#folds;
  }

  get skippedByReason() {
    return this.#skippedByReason;
  }

  get dirty() {
    return this.#dirty;
  }

  get valid() {
    return this.#valid;
  }

  get confirmation(): CirclesConfirmation {
    const placements = Array.filterMap(this.#included, (group) =>
      Option.map(Record.get(this.#channelsByKey, group.key), (channels) => ({
        group,
        channelIds: Array.map(channels, ({ id }) => id),
      })),
    );
    const [, groups] = Array.mapAccum(
      placements,
      HashSet.empty<string>(),
      (taken, { group, channelIds }): readonly [HashSet.HashSet<string>, ConfirmedGroup] => {
        const name = group.name.trim();
        const base = { groupId: group.groupId, name, emoji: group.emoji, channelIds };

        if (group.existingTeamId !== null) {
          return [taken, { ...base, target: { _tag: "existing", teamId: group.existingTeamId } }];
        }

        const slug = uniqueSlug(name, taken);
        const target = {
          _tag: "create",
          teamId: group.teamId,
          teamMemberId: group.teamMemberId,
          slug,
          visibility: "public",
        } as const;

        return [HashSet.add(taken, slug), { ...base, target }];
      },
    );
    const folds = pipe(
      this.#folds,
      Array.filter(({ group }) => group.included),
      Array.map(({ channel, group }) => ({ channelId: channel.id, groupId: group.groupId })),
    );
    const placed = HashSet.fromIterable([
      ...Array.flatMap(placements, ({ channelIds }) => channelIds),
      ...Array.map(folds, ({ channelId }) => channelId),
    ]);

    return {
      createdAt: Date.now(),
      groups,
      folds,
      skippedChannelIds: pipe(
        this.#channels,
        Array.filter(({ id }) => !HashSet.has(placed, id)),
        Array.map(({ id }) => id),
      ),
    };
  }

  channelsFor = (key: string) => this.#channelsByKey[key] ?? [];

  memberCountFor = (key: string) =>
    HashSet.size(
      HashSet.fromIterable(
        Array.flatMap(this.channelsFor(key), (channel) => channel.memberSlackIds),
      ),
    );

  descriptionFor = (key: string) =>
    pipe(
      this.channelsFor(key),
      Array.flatMap(({ purpose, topic }) => [purpose.trim(), topic.trim()]),
      Array.findFirst((text) => text.length > 0),
      Option.getOrNull,
    );

  skipReasonOf = (channel: CircleDraftChannel): ShownSkipReason =>
    pipe(
      Option.fromNullable(channel.groupId === null ? channel.skipReason : null),
      Option.flatMap((reason) => Array.findFirst(SKIP_REASON_ORDER, (shown) => shown === reason)),
      Option.getOrElse(() => "user" as const),
    );

  moveTargetsFor = (channelId: string) =>
    Array.filter(this.#visibleGroups, (group) => group.key !== this.#keyOf(channelId));

  foldTargetsFor = (channelId: string) =>
    Array.filter(
      this.#visibleGroups,
      (group) =>
        group.key !== this.#placementOf(channelId)?.key && HashSet.has(this.#ownKeys, group.key),
    );

  foldKeyFor = (channelId: string) => {
    const placement = this.#assigned(channelId);
    if (placement?.kind !== "group" || !this.#canFold({ channelId, key: placement.key })) {
      return null;
    }

    return placement.key;
  };

  toggleInclude = (key: string) => {
    this.#updateGroup(key, (group) =>
      group.isGeneral ? group : { ...group, included: !group.included },
    );
  };

  rename = (key: string, name: string) => {
    this.#updateGroup(key, (group) =>
      group.isGeneral ? group : { ...group, name: name.slice(0, CIRCLE_NAME_MAX_LENGTH) },
    );
  };

  setEmoji = (key: string, emoji: string) => {
    this.#updateGroup(key, (group) => (group.isGeneral ? group : { ...group, emoji }));
  };

  removeChannel = (channelId: string) => {
    this.#dirty = true;
    this.#assignment.set(channelId, null);
  };

  moveChannel = (channelId: string, toKey: string) => {
    if (!HashSet.has(this.#groupKeys, toKey)) return;

    this.#dirty = true;
    this.#assignment.set(channelId, { kind: "group", key: toKey });
  };

  foldInto = (channelId: string, key: string) => {
    if (!this.#canFold({ channelId, key })) return;

    this.#dirty = true;
    this.#assignment.set(channelId, { kind: "fold", key });
  };

  includeAsOwn = (channelId: string) => {
    const channel = Array.findFirst(this.#channels, ({ id }) => id === channelId);
    if (Option.isNone(channel)) return;

    const key = `${OWN_KEY_PREFIX}${channelId}`;
    const exists = Array.some(this.#groups, (group) => group.key === key);

    this.#dirty = true;
    this.#groups = exists
      ? Array.map(this.#groups, (group) =>
          group.key === key ? { ...group, included: true } : group,
        )
      : Array.append(this.#groups, ownDraftGroup(channel.value));
    this.#assignment.set(channelId, { kind: "group", key });
  };

  #assigned = (channelId: string) => {
    const placement = this.#assignment.get(channelId) ?? null;

    return placement !== null && HashSet.has(this.#groupKeys, placement.key) ? placement : null;
  };

  #placementOf = (channelId: string): CirclePlacement | null => {
    const placement = this.#assigned(channelId);
    if (placement?.kind === "fold" && !HashSet.has(this.#ownKeys, placement.key)) {
      return { kind: "group", key: placement.key };
    }

    return placement;
  };

  #keyOf = (channelId: string) => {
    const placement = this.#placementOf(channelId);

    return placement?.kind === "group" ? placement.key : null;
  };

  #canFold = ({ channelId, key }: FoldOptions) =>
    Array.some(this.#channels, ({ id, isGeneral }) => id === channelId && !isGeneral) &&
    Array.some(this.#channels, ({ id }) => {
      const placement = this.#assigned(id);

      return id !== channelId && placement?.kind === "group" && placement.key === key;
    });

  #updateGroup = (key: string, update: (group: CircleDraftGroup) => CircleDraftGroup) => {
    this.#dirty = true;
    this.#groups = Array.map(this.#groups, (group) => (group.key === key ? update(group) : group));
  };

  #seed = ({ groups, channels }: CirclesDraftSource) => {
    this.#channels = channels;
    if (this.#dirty) return;

    const previous = this.#groups;

    this.#groups = Array.map(groups, (group) =>
      draftGroup(
        group,
        Array.findFirst(previous, ({ key }) => key === group.id),
      ),
    );
    this.#assignment.clear();
    for (const channel of channels) this.#assignment.set(channel.id, seedPlacement(channel));
  };
}
