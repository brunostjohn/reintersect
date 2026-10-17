import { useQuery } from "@reintersect/database/zero/react";
import { getCircleMembersCountQuery, MEMBER_COUNT_LIMIT } from "@reintersect/zero";

export const useCircleMemberCount = (slug: string) => {
  const [rows, details] = useQuery(getCircleMembersCountQuery({ circleSlug: slug }));

  if (!(details.type === "complete" || rows.length > 0)) return;

  return {
    count: Math.min(rows.length, MEMBER_COUNT_LIMIT - 1),
    capped: rows.length >= MEMBER_COUNT_LIMIT,
  };
};
