import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

export const resetAgentSession = (conversationId: string) =>
  Effect.flatMap(APIClient, (client) =>
    client.Chat.agentSessionReset({ path: { id: conversationId } }),
  ).pipe(ReintersectClientRuntime.runPromiseExit);
