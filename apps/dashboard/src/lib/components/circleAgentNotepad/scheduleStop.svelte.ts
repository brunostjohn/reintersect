import type { NotepadSchedule } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { isJoinedMember } from "$lib/components/teams/joinedMember";
import { useZeroQuery } from "$lib/components/zero";
import { useOrgPermissions } from "$lib/hooks";
import { hasCurrentRole } from "$lib/hooks/rolePermissions";

const ADMIN_ROLES = ["owner", "admin"];

export const useScheduleStop = () => {
  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  const workspaceAdmin = $derived(orgPermissions.hasRole(ADMIN_ROLES));
  const stopperTeamIds = $derived(
    Array.filterMap(circlesQuery.current ?? [], (membership) =>
      isJoinedMember(membership) || hasCurrentRole(membership.role, ADMIN_ROLES)
        ? Option.fromNullable(membership.teamId)
        : Option.none(),
    ),
  );

  return {
    canStop: ({ row }: NotepadSchedule) =>
      workspaceAdmin ||
      row.createdByMemberId === auth.memberId ||
      Array.contains(stopperTeamIds, row.teamId),
  };
};
