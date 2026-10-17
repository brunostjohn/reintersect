import type { ReactNode } from "react";
import type { ConversationPickerSheetProps } from "@/components/circleChat/corrections/ConversationPickerSheet";
import type { ChatExtrasMenu } from "./chatExtrasContext";
import type { PromiseWhySheetProps } from "./PromiseWhySheet";
import type { FollowUpSheetState } from "./useFollowUpItems";
import { useState } from "react";
import { ConversationPickerSheet } from "@/components/circleChat/corrections/ConversationPickerSheet";
import { ChatExtrasContext } from "./chatExtrasContext";
import { FollowUpSheet } from "./FollowUpSheet";
import { PromiseWhySheet } from "./PromiseWhySheet";

export interface ChatExtrasSheets {
  readonly followUp: FollowUpSheetState;
  readonly why: PromiseWhySheetProps;
  readonly picker: ConversationPickerSheetProps | null;
}

export interface ChatExtrasScope {
  readonly menu: ChatExtrasMenu;
  readonly sheets: ChatExtrasSheets;
}

export interface ChatExtrasProviderProps {
  readonly extras: ChatExtrasScope;
  readonly children: ReactNode;
}

export const ChatExtrasProvider = ({ extras, children }: ChatExtrasProviderProps) => {
  const { followUp, why, picker } = extras.sheets;
  const [followUpUsed, setFollowUpUsed] = useState(followUp.target !== null);

  if (followUp.target !== null && !followUpUsed) setFollowUpUsed(true);

  return (
    <ChatExtrasContext.Provider value={extras.menu}>
      {children}
      {followUpUsed ? <FollowUpSheet {...followUp} /> : null}
      <PromiseWhySheet {...why} />
      {picker === null ? null : <ConversationPickerSheet {...picker} />}
    </ChatExtrasContext.Provider>
  );
};
