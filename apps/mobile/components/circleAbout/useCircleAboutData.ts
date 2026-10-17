import type { AboutMember } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { circleCardCircle } from "@/components/circleCard/circleCardModel";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { useMe } from "@/hooks/useMe";
import { usePresenceReader } from "@/lib/presence/context";
import { aboutCircleMembers, shownAboutMembers } from "./aboutModel";

export type CircleAboutState = "loading" | "ready" | "error";

export const useCircleAboutData = (slug: string) => {
  const presence = usePresenceReader();
  const { me } = useMe();
  const [row, details] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const memberCount = useCircleMemberCount(slug);
  const connection = useCircleConnection(row?.id);
  const role = membership?.role;
  const canManage = role === "owner" || role === "admin";
  const self: ReadonlyArray<AboutMember> =
    membership && membership.joinedAt != null && me
      ? [
          {
            id: membership.id,
            memberId: me.id,
            name: userDisplayName(me.user, ""),
            user: me.user ?? null,
          },
        ]
      : [];

  const state = (): CircleAboutState => {
    if (row) return "ready";
    if (details.type === "complete" || details.type === "error") return "error";

    return "loading";
  };

  return {
    state: state(),
    row,
    circle: row ? circleCardCircle(row) : undefined,
    members: row
      ? shownAboutMembers({
          self,
          members: aboutCircleMembers(row),
          presenceOf: presence.presenceOf,
        })
      : [],
    memberCount,
    canManage,
    canOpenSettings: canManage || role === "member",
    connection: connection.identity,
  };
};
