import type { DmPairStateResult } from "@reintersect/zero";
import type { MemberSource } from "@/components/chat/model/rowSources";
import type { StatusChip } from "@/components/chat/model/types";
import type { PairContext } from "./contextRows";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { contentText } from "@/components/chat/model/rowContent";
import { memberAuthor } from "@/components/chat/model/rowLabels";
import { waitingSideOf } from "./contextRows";

export type PairStateSource = Pick<
  NonNullable<DmPairStateResult>,
  "waitingOnMemberIds" | "waitingEvidenceMessageIds" | "waitingSince" | "updatedAt"
>;

export interface WaitingEvidenceSource {
  readonly id: string;
  readonly content: unknown;
  readonly createdAt: number;
  readonly fromMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
}

export interface WaitingChipOptions extends PairContext {
  readonly state: PairStateSource | undefined;
  readonly partner: MemberSource | undefined;
  readonly evidence: WaitingEvidenceSource | undefined;
}

export const waitingEvidenceId = (state: PairStateSource | undefined) =>
  Option.getOrUndefined(Array.last(state?.waitingEvidenceMessageIds ?? []));

export const dmWaitingStatus = ({
  state,
  partner,
  evidence,
  viewerId,
  partnerId,
}: WaitingChipOptions): StatusChip | null => {
  if (state === undefined) return null;

  const side = waitingSideOf(state.waitingOnMemberIds, { viewerId, partnerId });

  if (side === null) return null;

  const viewer = memberAuthor(null, { memberId: viewerId, viewerId });
  const other = memberAuthor(partner, { memberId: partnerId, viewerId });
  const cited = evidence?.id === waitingEvidenceId(state) ? evidence : undefined;

  return {
    phase: "waiting",
    engaged: true,
    circleStatusId: null,
    label: side === "both" ? m.dm_context_waiting_on_both() : null,
    icon: null,
    waitingOn: { viewer: [viewer], partner: [other], both: [viewer, other] }[side],
    waitingOnRoom: false,
    setBy: { kind: "machine", cause: null },
    why:
      cited === undefined
        ? null
        : {
            messageId: cited.id,
            author: memberAuthor(cited.fromMember, { memberId: cited.fromMemberId, viewerId }),
            snippet: contentText(cited.content),
            at: cited.createdAt,
          },
    changedAt: state.waitingSince ?? state.updatedAt,
  };
};
