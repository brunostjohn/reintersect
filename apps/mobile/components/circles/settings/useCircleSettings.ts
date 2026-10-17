import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const CIRCLE_NOT_FOUND_MESSAGE =
  m.mobile_settings_usecirclesettings_this_circle_doesn_t_exist();

export const useCircleSettings = (slug: string) => {
  const [circle, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [meTeamMember, meTeamMemberDetails] = useQuery(
    queries.circles.meMember({ teamSlug: slug }),
  );

  const myRole = meTeamMember?.role;
  const notFound = circleDetails.type === "complete" && !circle;

  return {
    canManage: myRole === "owner" || myRole === "admin",
    circle,
    iAmOwner: myRole === "owner",
    isLoading: !notFound && circle === undefined,
    meMemberSettled: meTeamMember !== undefined || meTeamMemberDetails.type !== "unknown",
    notFound,
  };
};
