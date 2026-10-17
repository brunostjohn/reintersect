import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useMyCirclesSynced = () => {
  const [, details] = useQuery(queries.circles.myCircles());

  return details.type === "complete";
};
