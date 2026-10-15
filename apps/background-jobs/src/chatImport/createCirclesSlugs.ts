import type { Prisma } from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { isReservedCircleSlug } from "@reintersect/effect/schema";
import { Array, HashSet, Option, pipe } from "effect";

export const CIRCLE_SLUG_ATTEMPTS = 50;

export type CircleVisibility = Prisma.TeamModel["visibility"];

export type CircleKind = Prisma.TeamModel["kind"];

export interface PendingCircle {
  readonly groupId: string;
  readonly name: string;
  readonly emoji: string;
  readonly requestedSlug: string;
  readonly kind: CircleKind | null;
  readonly visibility: CircleVisibility;
  readonly memberSourceIds: ReadonlyArray<string>;
  readonly joinedSourceIds: ReadonlyArray<string>;
}

export interface PlannedCircle {
  readonly groupId: string;
  readonly teamId: string;
  readonly ownerMembershipId: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
  readonly kind: CircleKind | null;
  readonly visibility: CircleVisibility;
  readonly memberSourceIds: ReadonlyArray<string>;
  readonly joinedSourceIds: ReadonlyArray<string>;
}

export const circleSlugCandidates = (slug: string) =>
  pipe(
    Array.range(1, CIRCLE_SLUG_ATTEMPTS),
    Array.map((suffix) => (suffix === 1 ? slug : `${slug}-${suffix}`)),
    Array.filter((candidate) => !isReservedCircleSlug(candidate)),
  );

export const collidingSlugCandidates = (circles: ReadonlyArray<PendingCircle>) =>
  Array.dedupe(
    Array.flatMap(circles, ({ requestedSlug, groupId }) => [
      ...circleSlugCandidates(requestedSlug),
      `${requestedSlug}-${groupId}`,
    ]),
  );

interface PlanCirclesOptions {
  readonly circles: ReadonlyArray<PendingCircle>;
  readonly takenSlugs: ReadonlyArray<string>;
}

export const planCircles = ({ circles, takenSlugs }: PlanCirclesOptions) =>
  Array.mapAccum(
    circles,
    HashSet.fromIterable(takenSlugs),
    (
      taken,
      { groupId, name, emoji, requestedSlug, kind, visibility, memberSourceIds, joinedSourceIds },
    ) => {
      const slug = pipe(
        [...circleSlugCandidates(requestedSlug), `${requestedSlug}-${groupId}`],
        Array.findFirst((candidate) => !HashSet.has(taken, candidate)),
        Option.getOrElse(() => `${requestedSlug}-${createId()}`),
      );
      const planned: PlannedCircle = {
        groupId,
        teamId: createId(),
        ownerMembershipId: createId(),
        name,
        emoji,
        slug,
        kind,
        visibility,
        memberSourceIds,
        joinedSourceIds,
      };

      return [HashSet.add(taken, slug), planned] as const;
    },
  )[1];
