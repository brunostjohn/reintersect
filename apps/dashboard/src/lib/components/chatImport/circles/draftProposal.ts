import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleDraftGroupSource,
  CircleKind,
  CirclePlacement,
  CirclesDraftSource,
  CircleVisibility,
  DraftState,
  PassedOverCircle,
} from "./types";
import { Array, HashSet, Option, Order, pipe, Schema } from "effect";
import { shownSkipReason } from "./circleDraftGroup";
import { NO_WIDENED, privateIdsIn } from "./circlePrivacy";
import { proposedThreadCircles, splitThreads } from "./privateThreads";

const PassedOverSchema = Schema.Struct({
  passedOver: Schema.Struct({
    name: Schema.String,
    reason: Schema.Literal("postsOnly", "wouldWiden"),
  }),
});

const passedOverOf = (matchFacts: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(PassedOverSchema)(matchFacts),
    ({ passedOver }): PassedOverCircle => passedOver,
  );

interface ProposedDestination {
  readonly existingTeamId: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility: CircleVisibility;
  readonly kind: CircleKind;
}

const proposedDestination = (group: CircleDraftGroupSource, chat: boolean) =>
  pipe(
    Option.fromNullable(group.team),
    Option.filter(() => chat && !group.isGeneral && group.teamId !== null),
    Option.map(
      ({ id, name, emoji, visibility, kind }): ProposedDestination => ({
        existingTeamId: id,
        name,
        emoji,
        visibility,
        kind,
      }),
    ),
  );

const draftGroup = (
  group: CircleDraftGroupSource,
  channels: readonly CircleDraftChannel[],
  chat: boolean,
): CircleDraftGroup => {
  const ownKind = group.isGeneral ? (group.team?.kind ?? group.kind) : group.kind;
  const kind = chat ? (ownKind ?? null) : null;
  const visibility = group.createVisibility ?? "public";
  const asNew = { name: group.name, emoji: group.emoji, visibility, kind };
  const destination = proposedDestination(group, chat);

  const created: CircleDraftGroup = {
    key: group.id,
    name: group.name,
    emoji: group.emoji,
    included: true,
    isGeneral: group.isGeneral,
    reason: group.proposedReason,
    existingTeamId: group.isGeneral ? group.teamId : null,
    origin: "proposal",
    visibility,
    widened:
      group.createVisibility === "public"
        ? new Set(privateIdsIn(Array.filter(channels, ({ groupId }) => groupId === group.id)))
        : NO_WIDENED,
    kind,
    asNew: null,
    notes: chat
      ? {
          kind,
          matchTeamId: Option.getOrNull(
            Option.map(destination, ({ existingTeamId }) => existingTeamId),
          ),
          matchSource: Option.isSome(destination) ? (group.matchSource ?? null) : null,
          passedOver: Option.getOrNull(passedOverOf(group.matchFacts)),
        }
      : null,
  };

  return Option.match(destination, {
    onNone: () => created,
    onSome: (existing): CircleDraftGroup => ({
      ...created,
      ...existing,
      widened: NO_WIDENED,
      asNew,
    }),
  });
};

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
        : Option.some([group.id, draftGroup(group, channels, source.chat ?? false)] as const),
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
