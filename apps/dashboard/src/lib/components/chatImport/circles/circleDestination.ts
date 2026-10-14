import type { CircleDraftGroup, ExistingCircle } from "./types";
import { Option } from "effect";
import { NO_WIDENED } from "./circlePrivacy";

export const intoExistingCircle = (
  group: CircleDraftGroup,
  { id, name, emoji, visibility, kind }: ExistingCircle,
): Option.Option<CircleDraftGroup> =>
  Option.liftPredicate(
    {
      ...group,
      existingTeamId: id,
      name,
      emoji,
      visibility,
      kind,
      widened: NO_WIDENED,
      included: true,
      asNew: group.asNew ?? {
        name: group.name,
        emoji: group.emoji,
        visibility: group.visibility,
        kind: group.kind,
      },
    },
    () => group.existingTeamId !== id,
  );

export const asNewCircle = (group: CircleDraftGroup): Option.Option<CircleDraftGroup> =>
  Option.map(
    Option.filter(Option.fromNullable(group.asNew), () => group.existingTeamId !== null),
    ({ name, emoji, visibility, kind }) => ({
      ...group,
      existingTeamId: null,
      name,
      emoji,
      visibility,
      kind,
      widened: NO_WIDENED,
      asNew: null,
    }),
  );

export const keepsProposedDestination = ({ existingTeamId, notes }: CircleDraftGroup) =>
  existingTeamId !== null && notes?.matchTeamId === existingTeamId;
