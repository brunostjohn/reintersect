import type { DmCall, DmCallPartner, DmCallPartnerUser } from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";

export const isPairCall = (
  call: Pick<DmCall, "dmMemberAId" | "dmMemberBId">,
  partnerMemberId: string,
) => call.dmMemberAId === partnerMemberId || call.dmMemberBId === partnerMemberId;

export const dmCallPartner = (
  memberId: string,
  user: DmCallPartnerUser | null | undefined,
): DmCallPartner => ({ memberId, name: userDisplayName(user), user: user ?? null });

export const otherPairMemberId = (
  call: Pick<DmCall, "dmMemberAId" | "dmMemberBId">,
  viewerMemberId: string | undefined,
) => (call.dmMemberAId === viewerMemberId ? call.dmMemberBId : call.dmMemberAId);
