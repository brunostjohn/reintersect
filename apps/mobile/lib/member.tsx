import type { ReactNode } from "react";
import { createContext, useContext } from "react";

export interface ActiveMemberIds {
  memberId: string;
  orgId: string;
  userId: string;
}

const MemberContext = createContext<ActiveMemberIds | null>(null);

interface MemberProviderProps {
  value: ActiveMemberIds;
  children: ReactNode;
}

export const MemberProvider = ({ value, children }: MemberProviderProps) => (
  <MemberContext.Provider value={value}>{children}</MemberContext.Provider>
);

export const useActiveMemberIds = () => {
  const ids = useContext(MemberContext);
  if (!ids) throw new Error("useActiveMemberIds requires MemberProvider");
  return ids;
};

export const useMyMemberId = () => useActiveMemberIds().memberId;
