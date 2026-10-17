import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export type MemberCardState = "loading" | "ready" | "unavailable" | "failed";

export const useMemberCardData = (memberId: string) => {
  const [person, personDetails] = useQuery(queries.people.person({ memberId }));
  const [profile, profileDetails] = useQuery(queries.memberProfile.byMember({ memberId }));
  const profileKnown = profile !== undefined || profileDetails.type !== "unknown";

  const state = (): MemberCardState => {
    if (person === undefined && personDetails.type === "error") return "failed";
    if (person === undefined && personDetails.type === "complete") return "unavailable";
    if (person === undefined || !profileKnown) return "loading";

    return "ready";
  };

  const retry = () => {
    if (personDetails.type === "error") personDetails.retry();
    if (profileDetails.type === "error") profileDetails.retry();
  };

  return { state: state(), person, profile: profile ?? null, retry };
};
