import { queries } from "@reintersect/zero";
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
