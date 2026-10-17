import type { ConversationType } from "@reintersect/database/browser";
import type { ReactNode } from "react";
import type { ExecuteAgentStore, ExecuteRequest } from "./PostExecuteSheetBody";
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { useOptionalPost } from "@/components/posts/postContext";
import { useAgentKindSelection } from "@/hooks/agents/useAgentKindSelection";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { agentKindName } from "@/lib/agents/agentKind";
import { useAgentModels } from "@/lib/agents/model";
import { PostExecuteSheetBody } from "./PostExecuteSheetBody";

interface PostExecuteContextValue {
  available: boolean;
  open: (request: ExecuteRequest) => void;
  agentStore: ExecuteAgentStore;
}

const PostExecuteContext = createContext<PostExecuteContextValue | null>(null);

export const usePostExecute = () => {
  const value = useContext(PostExecuteContext);
  if (!value) throw new Error("usePostExecute must be used within PostExecuteProvider");
  return value;
};

export const usePostExecuteAgentName = () => {
  const { agentStore } = usePostExecute();
  const kind = useAgentKindSelection();
  const sheetAgent = useSyncExternalStore(agentStore.subscribe, agentStore.current);
  const agent = sheetAgent ?? kind.agent;

  return agent === "reintersect" ? undefined : agentKindName(agent);
};

const createAgentStore = (): ExecuteAgentStore => {
  const state: { agent: ConversationType | undefined } = { agent: undefined };
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    current: () => state.agent,
    publish: (agent) => {
      if (state.agent === agent) return;
      state.agent = agent;
      for (const listener of listeners) listener();
    },
  };
};

const PostExecuteWarmData = () => {
  useAgentModels();
  useAgentModelProviderGate();

  return null;
};

const PostExecuteWarmup = () => {
  const [warm, setWarm] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setWarm(true));

    return () => cancelAnimationFrame(frame);
  }, []);

  return warm ? <PostExecuteWarmData /> : null;
};

export const PostExecuteProvider = ({ children }: { children: ReactNode }) => {
  const post = useOptionalPost();
  const writable = useCircleWritable();
  const enabled = useAgentsEnabled() === true && post !== undefined && writable;
  const [request, setRequest] = useState<ExecuteRequest | null>(null);
  const [opened, setOpened] = useState(false);
  const [agentStore] = useState(createAgentStore);

  const open = (next: ExecuteRequest) => {
    if (!enabled) return;
    setOpened(true);
    setRequest(next);
  };

  return (
    <PostExecuteContext.Provider value={{ available: enabled, open, agentStore }}>
      {children}
      {enabled && !opened ? <PostExecuteWarmup /> : null}
      {opened ? (
        <PostExecuteSheetBody
          request={request}
          enabled={enabled}
          agentStore={agentStore}
          onClose={() => setRequest(null)}
        />
      ) : null}
    </PostExecuteContext.Provider>
  );
};
