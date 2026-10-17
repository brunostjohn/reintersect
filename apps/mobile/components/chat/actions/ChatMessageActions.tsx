import type { ReactNode } from "react";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageActions } from "./useChatMessageMenu";
import { createContext, useContext } from "react";
import { ChatAgentNounContext } from "@/components/chat/rows/chatAgentNoun";
import { ReactionActorsHost } from "@/components/reactions/ReactionActorsHost";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useChatMessageActions } from "./useChatMessageMenu";

const ChatMessageActionsContext = createContext<ChatMessageActions | null>(null);

export interface ChatMessageActionsProviderProps {
  readonly surface: ChatSurface;
  readonly children: ReactNode;
}

export const ChatMessageActionsProvider = ({
  surface,
  children,
}: ChatMessageActionsProviderProps) => {
  const actions = useChatMessageActions(surface);
  const agentNoun = useAgentNoun();

  return (
    <ChatMessageActionsContext.Provider value={actions}>
      <ChatAgentNounContext.Provider value={agentNoun.title}>
        <ReactionActorsHost>{children}</ReactionActorsHost>
      </ChatAgentNounContext.Provider>
    </ChatMessageActionsContext.Provider>
  );
};

export const useSharedChatMessageActions = (surface: ChatSurface) => {
  const shared = useContext(ChatMessageActionsContext);

  return shared?.surface === surface ? shared : null;
};
