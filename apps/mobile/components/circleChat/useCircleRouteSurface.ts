import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useCircleChatSurface } from "./useCircleChatSurface";

export const useCircleRouteSurface = (slug: string) => {
  const [circle, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [memberships] = useQuery(queries.circles.myCircles());
  const listed =
    circle ??
    pipe(
      Array.findFirst(memberships, ({ team }) => team?.slug === slug),
      Option.flatMap(({ team }) => Option.fromNullable(team)),
      Option.getOrUndefined,
    );
  const surface = useCircleChatSurface({ teamId: listed?.id, listedKind: listed?.kind });
  const unresolved =
    circle === undefined && (circleDetails.type === "complete" || circleDetails.type === "error");

  return { circle, unresolved, ...surface };
};
