import type { CircleTeamSource, ExistingCircle } from "./types";
import { Array, Option, Order, pipe } from "effect";

interface MemberCircle extends CircleTeamSource {
  readonly slug: string;
  readonly external: boolean;
}

interface CircleMembership {
  readonly joinedAt?: number | null;
  readonly team?: MemberCircle | null | undefined;
}

interface ProposedCircle {
  readonly isGeneral: boolean;
  readonly team?: CircleTeamSource | null | undefined;
}

export interface ExistingCirclesOptions {
  readonly memberships: readonly CircleMembership[];
  readonly groups: readonly ProposedCircle[];
}

const GENERAL_SLUG = "general";

const BY_NAME = Order.mapInput(Order.string, ({ name }: ExistingCircle) =>
  name.toLocaleLowerCase(),
);

const toExisting = (
  { id, name, emoji, visibility, kind }: CircleTeamSource,
  joined: boolean,
): ExistingCircle => ({ id, name, emoji, visibility, kind, joined });

export const existingCirclesOf = ({ memberships, groups }: ExistingCirclesOptions) => {
  const mine = Array.filterMap(memberships, ({ team, joinedAt }) =>
    pipe(
      Option.fromNullable(team),
      Option.filter(({ slug, external }) => slug !== GENERAL_SLUG && !external),
      Option.map((circle) => toExisting(circle, joinedAt != null)),
    ),
  );
  const proposed = Array.filterMap(groups, ({ isGeneral, team }) =>
    pipe(
      Option.fromNullable(team),
      Option.filter(() => !isGeneral),
      Option.map((circle) => toExisting(circle, false)),
    ),
  );

  return Array.sort(
    Array.dedupeWith([...mine, ...proposed], (left, right) => left.id === right.id),
    BY_NAME,
  );
};
