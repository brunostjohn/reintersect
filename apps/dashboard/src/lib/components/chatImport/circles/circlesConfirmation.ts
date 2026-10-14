import type { CirclesConfirmation } from "$lib/components/chatImport/types";
import type { ConfirmedCircle, ConfirmedGroup, ThreadCircle } from "./types";
import { Array, HashSet, Option } from "effect";
import { uniqueSlug } from "./circleDraftGroup";
import { effectiveVisibility, NO_WIDENED } from "./circlePrivacy";

export interface CirclesConfirmationOptions {
  readonly circles: readonly ConfirmedCircle[];
  readonly channelIds: readonly string[];
}

export const threadConfirmedCircle = ([threadId, { key, name, emoji }]: readonly [
  string,
  ThreadCircle,
]): ConfirmedCircle => ({
  circle: {
    key,
    name,
    emoji,
    included: true,
    isGeneral: false,
    reason: null,
    existingTeamId: null,
    origin: "user",
    visibility: "private",
    widened: NO_WIDENED,
    kind: null,
    asNew: null,
    notes: null,
  },
  channelIds: [threadId],
  foldIds: [],
  privateIds: [threadId],
});

interface PlacedCircle extends ConfirmedCircle {
  readonly channelIds: Array.NonEmptyReadonlyArray<string>;
}

const confirmedGroup = (
  taken: HashSet.HashSet<string>,
  { circle, channelIds, privateIds }: PlacedCircle,
): readonly [HashSet.HashSet<string>, ConfirmedGroup] => {
  const name = circle.name.trim();
  const widened = Array.filter(privateIds, (id) => circle.widened.has(id));
  const unwidened = Array.filter(privateIds, (id) => !circle.widened.has(id));
  const base = { groupId: circle.key, name, emoji: circle.emoji.trim(), channelIds };

  if (circle.existingTeamId !== null) {
    return [
      taken,
      {
        ...base,
        target: { _tag: "existing", teamId: circle.existingTeamId },
        widenedChannelIds: widened,
      },
    ];
  }

  const slug = uniqueSlug(name, taken);
  const visibility = effectiveVisibility(circle, unwidened.length);
  const target = { _tag: "create", slug, visibility } as const;

  return [
    HashSet.add(taken, slug),
    {
      ...base,
      target,
      widenedChannelIds: visibility === "public" ? widened : [],
      ...(circle.kind === null ? {} : { kind: circle.kind }),
    },
  ];
};

export const circlesConfirmation = ({
  circles,
  channelIds,
}: CirclesConfirmationOptions): CirclesConfirmation => {
  const placed = Array.filterMap(circles, (circle) =>
    Array.isNonEmptyReadonlyArray(circle.channelIds)
      ? Option.some<PlacedCircle>({ ...circle, channelIds: circle.channelIds })
      : Option.none(),
  );
  const [, groups] = Array.mapAccum(placed, HashSet.empty<string>(), confirmedGroup);
  const folds = Array.flatMap(placed, ({ circle, foldIds }) =>
    Array.map(foldIds, (channelId) => ({ channelId, groupId: circle.key })),
  );
  const confirmed = new Set([
    ...Array.flatMap(placed, ({ channelIds: own }) => own),
    ...Array.map(folds, ({ channelId }) => channelId),
  ]);

  return {
    createdAt: Date.now(),
    groups,
    folds,
    skippedChannelIds: Array.filter(channelIds, (id) => !confirmed.has(id)),
  };
};
