import type {
  PublicLinkGateCircle,
  PublicLinkGateTarget,
  PublicLinkSource,
} from "@reintersect/effect/publicLinks";
import { useQuery } from "@reintersect/database/zero/react";
import { canSharePublicly } from "@reintersect/effect/publicLinks";
import { queries } from "@reintersect/zero";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { usePublicLinksFlag } from "@/hooks/publicLinks/usePublicLinksFlag";
import { useMyMemberId } from "@/lib/member";

interface GateTargetOptions {
  readonly source: PublicLinkSource;
  readonly viewerMemberId: string;
  readonly circle: PublicLinkGateCircle;
}

const circleIdOf = (source: PublicLinkSource | undefined) =>
  source === undefined || source.kind === "agentChat" ? undefined : source.teamId;

const gateTargetOf = ({
  source,
  viewerMemberId,
  circle,
}: GateTargetOptions): PublicLinkGateTarget =>
  source.kind === "agentChat"
    ? { kind: "agentChat", ownerMemberId: source.ownerMemberId, viewerMemberId }
    : { kind: source.kind, circle, unsupported: source.unsupported };

export const usePublicLinkGate = (source: PublicLinkSource | undefined) => {
  const memberId = useMyMemberId();
  const flag = usePublicLinksFlag();
  const circleId = circleIdOf(source);
  const connection = useCircleConnection(circleId);
  const [org, orgDetails] = useQuery(queries.orgs.current());
  const [circle, circleDetails] = useQuery(
    circleId !== undefined && queries.circles.byId({ circleId }),
  );

  const failures = [orgDetails, circleDetails].flatMap((details) =>
    details.type === "error" ? [details] : [],
  );
  const workspaceEnabled = org?.publicLinksEnabled === true;
  const circleReady =
    circleId === undefined || (circleDetails.type === "complete" && connection.complete);
  const ready = flag.resolved && orgDetails.type === "complete" && circleReady;
  const shareable =
    source !== undefined &&
    ready &&
    canSharePublicly({
      flagOn: flag.enabled,
      workspaceEnabled,
      target: gateTargetOf({
        source,
        viewerMemberId: memberId,
        circle: {
          external: circle?.external ?? true,
          connected: connection.identity !== undefined,
        },
      }),
    });

  return {
    memberId,
    ready,
    shareable,
    workspaceEnabled,
    failed: failures.length > 0,
    retry: () => {
      for (const failure of failures) failure.retry();
    },
  };
};
