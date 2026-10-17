import type { DmCall, DmCallPartner, DmCallPartnerUser } from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";

type CallPair = Pick<DmCall, "dmMemberAId" | "dmMemberBId">;

export const isPairCall = (call: CallPair, partnerMemberId: string) =>
  call.dmMemberAId === partnerMemberId || call.dmMemberBId === partnerMemberId;

export const dmCallPartner = (
  memberId: string,
  user: DmCallPartnerUser | null | undefined,
): DmCallPartner => ({ memberId, name: userDisplayName(user), user: user ?? null });

export const otherPairMemberId = (call: CallPair, viewerMemberId: string) =>
  call.dmMemberAId === viewerMemberId ? call.dmMemberBId : call.dmMemberAId;
