import type { RunPhase } from "./types";
import { hasSharePermission } from "@reintersect/zero/helpers";

interface RunMemberGrant {
  readonly memberId: string;
  readonly permission: string;
}

interface RunCircleGrant {
  readonly teamId: string;
  readonly permission: string;
}

interface CanWriteRunOptions {
  readonly ownerMemberId: string;
  readonly viewerMemberId: string;
  readonly memberGrants: readonly RunMemberGrant[];
  readonly circleGrants: readonly RunCircleGrant[];
  readonly viewerTeamIds: ReadonlySet<string>;
}

export const canWriteRun = ({
  ownerMemberId,
  viewerMemberId,
  memberGrants,
  circleGrants,
  viewerTeamIds,
}: CanWriteRunOptions) =>
  ownerMemberId === viewerMemberId ||
  memberGrants.some(
    ({ memberId, permission }) =>
      memberId === viewerMemberId && hasSharePermission(permission, "readWrite"),
  ) ||
  circleGrants.some(
    ({ teamId, permission }) =>
      viewerTeamIds.has(teamId) && hasSharePermission(permission, "readWrite"),
  );

export const isTerminalRunPhase = (phase: RunPhase) => phase === "failed" || phase === "settled";
