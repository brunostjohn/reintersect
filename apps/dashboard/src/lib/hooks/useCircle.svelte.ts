import type { TTL } from "@reintersect/database/zero";
import { getCircleMembersCountQuery, MEMBER_COUNT_LIMIT, queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const useCircle = (slug: () => string) => {
  const myCirclesQuery = useZeroQuery(() => queries.circles.myCircles());
  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug() }));
  const thisCircle = $derived(
    !thisCircleQuery.stale && thisCircleQuery.current?.slug === slug()
      ? thisCircleQuery.current
      : undefined,
  );
  const circle = $derived.by(() => {
    if (thisCircle) return thisCircle;
    if (!thisCircleQuery.stale && (thisCircleQuery.notFound || thisCircleQuery.error)) return;
    return myCirclesQuery.current?.find(({ team }) => team?.slug === slug())?.team;
  });

  return {
    get circle() {
      return circle;
    },
    get thisCircle() {
      return thisCircle;
    },
    thisCircleQuery,
  };
};

export const useCircleMemberCount = (slug: () => string, ttl?: TTL) => {
  const countQuery = useZeroQuery(() => getCircleMembersCountQuery({ circleSlug: slug() }), {
    ttl,
  });
  const memberCount = $derived.by(() => {
    const rows = countQuery.stale ? undefined : countQuery.current;

    if (rows === undefined || !(countQuery.complete || rows.length > 0)) return;

    return {
      count: Math.min(rows.length, MEMBER_COUNT_LIMIT - 1),
      capped: rows.length >= MEMBER_COUNT_LIMIT,
    };
  });

  return {
    get current() {
      return memberCount;
    },
  };
};
