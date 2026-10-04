import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleDraftGroupSource,
  CirclePlacement,
  CircleSkipReason,
  CirclesDraftSource,
  DraftState,
  ShownSkipReason,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { Array, HashSet, Option, Order, pipe } from "effect";
import slugify from "slugify";

export const SKIP_REASON_ORDER = [
  "archived",
  "empty",
  "botFeed",
  "inactive",
  "user",
] as const satisfies readonly CircleSkipReason[];

export const DEFAULT_CIRCLE_EMOJI = "💬";

export const CIRCLE_NAME_MAX_LENGTH = 80;

export const CHANNEL_NAME_ORDER = Order.mapInput(
  Order.string,
  (channel: Pick<CircleDraftChannel, "name">) => channel.name,
);

export const isSharedChannel = ({
  sharedWithTeamIds,
}: Pick<CircleDraftChannel, "sharedWithTeamIds">) => sharedWithTeamIds.length > 0;

export const circleDisplayName = (group: Pick<CircleDraftGroup, "name">) =>
  group.name.trim() || m.slack_import_untitled_circle();

export const suggestedCircleName = (channelName: string) =>
  pipe(
    channelName.replace(/^#/, "").split(/[-_\s]+/),
    Array.filter((word) => word.length > 0),
    Array.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`),
    Array.join(" "),
  );

const baseSlug = (name: string) =>
  slugify(name, { lower: true, strict: true, trim: true }).replace(/-+/g, "-") || "circle";

export const uniqueSlug = (name: string, taken: HashSet.HashSet<string>) => {
  const base = baseSlug(name);

  return pipe(
    Array.range(1, HashSet.size(taken) + 1),
    Array.map((suffix) => (suffix === 1 ? base : `${base}-${suffix}`)),
    Array.findFirst((slug) => !HashSet.has(taken, slug)),
    Option.getOrElse(() => `${base}-${createId()}`),
  );
};

export const shownSkipReason = (reason: CircleSkipReason | null) =>
  pipe(
    Option.fromNullable(reason),
    Option.flatMap((proposed) => Array.findFirst(SKIP_REASON_ORDER, (shown) => shown === proposed)),
    Option.getOrElse(() => "user" as const),
  );

export const placementKey = (placement: CirclePlacement) =>
  placement.kind === "skipped"
    ? `skipped:${placement.reason}`
    : `${placement.kind}:${placement.key}`;

export const circleKeyOf = (placement: CirclePlacement) =>
  placement.kind === "skipped" ? Option.none() : Option.some(placement.key);

export const circleAt = (key: string): CirclePlacement => ({ kind: "circle", key });

export const foldAt = (key: string): CirclePlacement => ({ kind: "fold", key });

export const skippedAs = (reason: ShownSkipReason): CirclePlacement => ({
  kind: "skipped",
  reason,
});

export const draftGroup = (group: CircleDraftGroupSource): CircleDraftGroup => ({
  key: group.id,
  name: group.name,
  emoji: group.emoji,
  included: true,
  isGeneral: group.isGeneral,
  reason: group.proposedReason,
  existingTeamId: group.isGeneral ? group.teamId : null,
  origin: "proposal",
  visibility: "public",
});

export const newCircleGroup = (name: string): CircleDraftGroup => ({
  key: createId(),
  name: name.trim().slice(0, CIRCLE_NAME_MAX_LENGTH),
  emoji: DEFAULT_CIRCLE_EMOJI,
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  origin: "user",
  visibility: "public",
});

const proposedKind = (channel: CircleDraftChannel) =>
  channel.decision === "fold" && !channel.isGeneral ? ("fold" as const) : ("circle" as const);

const seedPlacement = (
  channel: CircleDraftChannel,
  circles: ReadonlyMap<string, CircleDraftGroup>,
): CirclePlacement =>
  pipe(
    Option.fromNullable(channel.groupId),
    Option.filter((key) => circles.has(key)),
    Option.match({
      onNone: () => ({ kind: "skipped" as const, reason: shownSkipReason(channel.skipReason) }),
      onSome: (key) => ({ kind: proposedKind(channel), key }),
    }),
  );

export const draftProposal = ({ groups, channels }: CirclesDraftSource): DraftState => {
  const circles = new Map(Array.map(groups, (group) => [group.id, draftGroup(group)] as const));
  const seeded = Array.map(
    channels,
    (channel) => [channel.id, seedPlacement(channel, circles)] as const,
  );
  const ownKeys = new Set(
    Array.filterMap(seeded, ([, placement]) =>
      placement.kind === "circle" ? Option.some(placement.key) : Option.none(),
    ),
  );
  const settled = Array.map(seeded, ([id, placement]): readonly [string, CirclePlacement] =>
    placement.kind === "fold" && !ownKeys.has(placement.key)
      ? [id, { kind: "circle", key: placement.key }]
      : [id, placement],
  );
  const owned = Array.groupBy(
    Array.filterMap(settled, ([, placement]) =>
      placement.kind === "circle" ? Option.some(placement.key) : Option.none(),
    ),
    (key) => key,
  );
  const proposalOrder = Order.combineAll<CircleDraftGroup>([
    Order.mapInput(Order.boolean, ({ isGeneral }) => !isGeneral),
    Order.mapInput(Order.reverse(Order.number), ({ key }) => owned[key]?.length ?? 0),
    Order.mapInput(Order.string, ({ name }) => name),
  ]);

  return {
    circles: new Map(
      Array.map(
        Array.sort(circles.values(), proposalOrder),
        (group) => [group.key, group] as const,
      ),
    ),
    placements: new Map(settled),
  };
};
