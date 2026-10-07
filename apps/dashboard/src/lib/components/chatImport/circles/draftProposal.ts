import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleDraftGroupSource,
  CirclePlacement,
  CirclesDraftSource,
  DraftState,
} from "./types";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { shownSkipReason } from "./circleDraftGroup";
import { NO_WIDENED, privateIdsIn } from "./circlePrivacy";
import { proposedThreadCircles, splitThreads } from "./privateThreads";

const draftGroup = (
  group: CircleDraftGroupSource,
  channels: readonly CircleDraftChannel[],
): CircleDraftGroup => ({
  key: group.id,
  name: group.name,
  emoji: group.emoji,
  included: true,
  isGeneral: group.isGeneral,
  reason: group.proposedReason,
  existingTeamId: group.isGeneral ? group.teamId : null,
  origin: "proposal",
  visibility: group.createVisibility ?? "public",
  widened:
    group.createVisibility === "public"
      ? new Set(privateIdsIn(Array.filter(channels, ({ groupId }) => groupId === group.id)))
      : NO_WIDENED,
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

export const draftProposal = (source: CirclesDraftSource): DraftState => {
  const { channels } = splitThreads(source.channels);
  const { threadCircles, threadGroupIds } = proposedThreadCircles(source);
  const circles = new Map(
    Array.filterMap(source.groups, (group) =>
      HashSet.has(threadGroupIds, group.id)
        ? Option.none()
        : Option.some([group.id, draftGroup(group, channels)] as const),
    ),
  );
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
    threadCircles,
  };
};
