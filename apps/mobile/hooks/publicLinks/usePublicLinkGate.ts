import type {
  PublicLinkGateCircle,
  PublicLinkGateTarget,
  PublicLinkSource,
} from "@reintersect/effect/publicLinks";
import { useQuery } from "@reintersect/database/zero/react";
import { canSharePublicly } from "@reintersect/effect/publicLinks";
import { queries } from "@reintersect/zero";
import { Match } from "effect";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { usePublicLinksFlag } from "@/hooks/publicLinks/usePublicLinksFlag";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { useMyMemberId } from "@/lib/member";

interface GateTargetOptions {
  readonly source: PublicLinkSource;
  readonly viewerMemberId: string;
  readonly circle: PublicLinkGateCircle;
  readonly chatSurface: boolean;
}

const circleIdOf = (source: PublicLinkSource | undefined) => {
  if (source === undefined || source.kind === "agentChat" || source.kind === "passport") {
    return undefined;
  }

  return source.teamId ?? undefined;
};

const isChatSource = (source: PublicLinkSource | undefined) =>
  source?.kind === "chatMessage" || source?.kind === "chatConversation";

const gateTargetOf = ({
  source,
  viewerMemberId,
  circle,
  chatSurface,
}: GateTargetOptions): PublicLinkGateTarget =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ kind, unsupported }) => ({ kind, circle, unsupported }),
      decision: ({ kind, unsupported }) => ({ kind, circle, unsupported }),
      agentChat: ({ ownerMemberId }) => ({
        kind: "agentChat" as const,
        ownerMemberId,
        viewerMemberId,
      }),
      passport: ({ memberId }) => ({
        kind: "passport" as const,
        ownerMemberId: memberId,
        viewerMemberId,
      }),
      chatMessage: ({ kind, unsupported }) => ({ kind, circle, unsupported, chatSurface }),
      chatConversation: ({ kind, unsupported }) => ({ kind, circle, unsupported, chatSurface }),
      story: ({ teamId, audience, ownerMemberId, closed }) => ({
        kind: "story" as const,
        audience,
        circle: teamId === null ? null : circle,
        ownerMemberId,
        viewerMemberId,
        closed,
      }),
    }),
  );

export const usePublicLinkGate = (source: PublicLinkSource | undefined) => {
  const memberId = useMyMemberId();
  const flag = usePublicLinksFlag();
  const chatFlag = useCircleChatFlag();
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
  const chatReady = !isChatSource(source) || chatFlag !== undefined;
  const ready = flag.resolved && orgDetails.type === "complete" && circleReady && chatReady;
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
        chatSurface: chatFlag === true && circle?.kind === "chat",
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
