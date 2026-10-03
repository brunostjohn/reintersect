import type { CirclesConfirmation } from "$lib/components/slackImport/types";
import type { ConfirmedCircle, ConfirmedGroup } from "./types";
import { Array, HashSet, Option } from "effect";
import { uniqueSlug } from "./circleDraftGroup";

export interface CirclesConfirmationOptions {
  readonly circles: readonly ConfirmedCircle[];
  readonly channelIds: readonly string[];
}

export const circlesConfirmation = ({
  circles,
  channelIds,
}: CirclesConfirmationOptions): CirclesConfirmation => {
  const placed = Array.filterMap(circles, ({ circle, channelIds: own, foldIds }) =>
    Array.isNonEmptyReadonlyArray(own)
      ? Option.some({ circle, channelIds: own, foldIds })
      : Option.none(),
  );
  const [, groups] = Array.mapAccum(
    placed,
    HashSet.empty<string>(),
    (taken, { circle, channelIds: own }): readonly [HashSet.HashSet<string>, ConfirmedGroup] => {
      const name = circle.name.trim();
      const base = { groupId: circle.key, name, emoji: circle.emoji.trim(), channelIds: own };

      if (circle.existingTeamId !== null) {
        return [taken, { ...base, target: { _tag: "existing", teamId: circle.existingTeamId } }];
      }

      const slug = uniqueSlug(name, taken);
      const target = { _tag: "create", slug, visibility: circle.visibility } as const;

      return [HashSet.add(taken, slug), { ...base, target }];
    },
  );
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
