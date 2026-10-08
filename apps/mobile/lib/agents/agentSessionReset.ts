import { Effect } from "effect";
import { createContext, useContext } from "react";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

export const resetAgentSession = (conversationId: string) =>
  Effect.flatMap(APIClient, (client) =>
    client.Chat.agentSessionReset({ path: { id: conversationId } }),
  ).pipe(ReintersectClientRuntime.runPromiseExit);

export const AgentSessionContext = createContext<string | undefined>(undefined);

export const useAgentSessionConversation = () => useContext(AgentSessionContext);
