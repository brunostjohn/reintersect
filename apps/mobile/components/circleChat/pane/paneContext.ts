import type { ReactNode } from "react";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow, CitedMessage, StatusChip } from "@/components/chat/model/types";
import type { ChatRowCallbacks } from "@/components/chat/rows/types";
import { createContext, useContext } from "react";

export interface PaneWhy {
  readonly label: string;
  readonly status: StatusChip | null;
  readonly cited: CitedMessage | null;
}

export interface PaneActions {
  readonly surface: ChatSurface;
  readonly callbacks: ChatRowCallbacks;
  readonly onReply: (row: ChatMessageRow) => void;
  readonly onEdit: (row: ChatMessageRow) => void;
  readonly onShowInChat: (row: ChatMessageRow) => void;
  readonly onWhy: (why: PaneWhy) => void;
}

export const PaneActionsContext = createContext<PaneActions | null>(null);

export const PaneHeaderContext = createContext<ReactNode>(null);

export const usePaneActions = () => {
  const actions = useContext(PaneActionsContext);

  if (actions === null) throw new Error("usePaneActions must be used inside the conversation pane");

  return actions;
};
