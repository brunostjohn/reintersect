import type { Prisma } from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { Array, HashSet, Option, pipe } from "effect";

export const CIRCLE_SLUG_ATTEMPTS = 50;

export type CircleVisibility = Prisma.TeamModel["visibility"];

export interface PendingCircle {
  readonly groupId: string;
  readonly name: string;
  readonly emoji: string;
  readonly requestedSlug: string;
  readonly visibility: CircleVisibility;
  readonly memberSourceIds: ReadonlyArray<string>;
}

export interface PlannedCircle {
  readonly groupId: string;
  readonly teamId: string;
  readonly ownerMembershipId: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
  readonly visibility: CircleVisibility;
  readonly memberSourceIds: ReadonlyArray<string>;
}

export const circleSlugCandidates = (slug: string) =>
  Array.map(Array.range(1, CIRCLE_SLUG_ATTEMPTS), (suffix) =>
    suffix === 1 ? slug : `${slug}-${suffix}`,
  );

export const collidingSlugCandidates = (circles: ReadonlyArray<PendingCircle>) =>
  Array.dedupe(Array.flatMap(circles, ({ requestedSlug }) => circleSlugCandidates(requestedSlug)));

interface PlanCirclesOptions {
  readonly circles: ReadonlyArray<PendingCircle>;
  readonly takenSlugs: ReadonlyArray<string>;
}

export const planCircles = ({ circles, takenSlugs }: PlanCirclesOptions) =>
  Array.mapAccum(
    circles,
    HashSet.fromIterable(takenSlugs),
    (taken, { groupId, name, emoji, requestedSlug, visibility, memberSourceIds }) => {
      const slug = pipe(
        circleSlugCandidates(requestedSlug),
        Array.findFirst((candidate) => !HashSet.has(taken, candidate)),
        Option.getOrElse(() => `${requestedSlug}-${groupId}`),
      );
      const planned: PlannedCircle = {
        groupId,
        teamId: createId(),
        ownerMembershipId: createId(),
        name,
        emoji,
        slug,
        visibility,
        memberSourceIds,
      };

      return [HashSet.add(taken, slug), planned] as const;
    },
  )[1];
