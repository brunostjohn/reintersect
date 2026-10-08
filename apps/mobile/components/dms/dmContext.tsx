import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ReactNode } from "react";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { createContext, useContext } from "react";

export type Conversation = QueryResultType<typeof queries.people.conversation>;
export type ChatMessage = QueryResultType<typeof queries.people.messagesPaginated>[number];

export interface DMContextValue {
  partnerId: string;
  toggleReaction: (message: ChatMessage, emoji: string, isReacted: boolean) => void;
  messageMenuItems: (message: ChatMessage) => NativeContextMenuItem[];
}

const DMContext = createContext<DMContextValue | null>(null);

export interface DMProviderProps extends DMContextValue {
  children: ReactNode;
}

export const DMProvider = ({
  children,
  partnerId,
  toggleReaction,
  messageMenuItems,
}: DMProviderProps) => {
  const value = { messageMenuItems, partnerId, toggleReaction };
  return <DMContext.Provider value={value}>{children}</DMContext.Provider>;
};

export const useDM = (): DMContextValue => {
  const value = useContext(DMContext);
  if (!value) throw new Error("useDM must be used within a DMProvider");
  return value;
};
