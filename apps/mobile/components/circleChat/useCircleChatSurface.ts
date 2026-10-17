import type { TeamKind } from "@reintersect/effect/schema";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { circleChatSurfaceState } from "@/components/circleChat/circleChatSurfaceState";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";

interface CircleChatSurfaceOptions {
  readonly teamId: string | undefined;
  readonly listedKind?: TeamKind | undefined;
}

export const useCircleChatSurface = ({ teamId, listedKind }: CircleChatSurfaceOptions) => {
  const flag = useCircleChatFlag();
  const [row, details] = useQuery(
    flag === true && teamId !== undefined && queries.circleChat.membership({ teamId }),
  );
  const membership = row?.teamId === teamId ? row : undefined;
  const team = membership?.team;
  const circle =
    team === undefined || team.id !== teamId
      ? undefined
      : { kind: team.kind, external: team.external, chatCapable: isChatCapableCircle(team) };
  const settled = teamId !== undefined && (details.type === "complete" || details.type === "error");

  return { state: circleChatSurfaceState({ circle, flag, listedKind, settled }), membership };
};
