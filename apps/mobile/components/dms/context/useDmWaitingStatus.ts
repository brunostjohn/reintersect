import type { MemberSource } from "@/components/chat/model/rowSources";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useMyMemberId } from "@/lib/member";
import { dmWaitingStatus, waitingEvidenceId } from "./waitingChip";

export interface DmWaitingStatusOptions {
  readonly partnerId: string;
  readonly partner: MemberSource | undefined;
  readonly enabled: boolean;
}

export const useDmWaitingStatus = ({ partnerId, partner, enabled }: DmWaitingStatusOptions) => {
  const viewerId = useMyMemberId();
  const [state] = useQuery(enabled && queries.dmExtras.pairState({ personId: partnerId }));
  const evidenceId = waitingEvidenceId(state ?? undefined);
  const [evidence] = useQuery(
    evidenceId !== undefined &&
      queries.people.oneSingularMessage({ id: evidenceId, personId: partnerId }),
  );

  return dmWaitingStatus({
    state: state ?? undefined,
    partner,
    evidence: evidence ?? undefined,
    viewerId,
    partnerId,
  });
};
