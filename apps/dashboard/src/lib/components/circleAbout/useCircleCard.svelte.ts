import type { MemberPresence } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useCircleMemberCount } from "$lib/hooks";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
import { usePresence } from "$lib/presence";
import {
  CIRCLE_CARD_FACES,
  circleCardAction,
  circleCardCircle,
  circleMembers,
  sortByPresence,
} from "./circleCard";

const offline = (): MemberPresence => "offline";

export const useCircleCard = (slug: () => string) => {
  const presence = usePresence();
  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug() }), {
    ttl: INTENT_PREFETCH_TTL,
  });
  const membershipQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug() }), {
    ttl: INTENT_PREFETCH_TTL,
  });
  const memberCount = useCircleMemberCount(slug, INTENT_PREFETCH_TTL);
  const joinMutation = useZeroMutation(() => ({
    mutator: mutators.circleMembership.join,
    errorMessage: m.circles_join_failed(),
  }));

  const row = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug() ? circleQuery.current : undefined,
  );
  const membership = $derived(membershipQuery.stale ? undefined : membershipQuery.current);
  const membershipKnown = $derived(
    !membershipQuery.stale && (membership !== undefined || membershipQuery.complete),
  );
  const circle = $derived(row && circleCardCircle(row));
  const faces = $derived(
    row
      ? Array.take(
          sortByPresence(circleMembers(row), presence?.presenceOf ?? offline),
          CIRCLE_CARD_FACES,
        )
      : [],
  );
  const action = $derived(
    circle && membershipKnown ? circleCardAction(circle.visibility, membership) : undefined,
  );
  const unavailable = $derived(
    !circleQuery.stale && (circleQuery.notFound || circleQuery.error !== undefined),
  );

  return {
    get circle() {
      return circle;
    },
    get faces() {
      return faces;
    },
    get memberCount() {
      return memberCount.current;
    },
    get action() {
      return action;
    },
    get unavailable() {
      return unavailable;
    },
    get joinPending() {
      return joinMutation.isPending;
    },
    join: () => {
      if (circle) void joinMutation.mutate({ teamId: circle.id });
    },
  };
};
