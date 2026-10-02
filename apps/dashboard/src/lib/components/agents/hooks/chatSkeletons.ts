import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Array, Option } from "effect";

export interface ChatSkeletonEvent {
  readonly userMessage?: { readonly id: string } | null;
  readonly assistantMessage?: { readonly id: string } | null;
}

const skeletonOf = ({ userMessage, assistantMessage }: ChatSkeletonEvent) => {
  if (userMessage != null) {
    return Option.some<AgentUIMessage>({ id: userMessage.id, role: "user", parts: [] });
  }
  if (assistantMessage != null) {
    return Option.some<AgentUIMessage>({ id: assistantMessage.id, role: "assistant", parts: [] });
  }

  return Option.none<AgentUIMessage>();
};

export const chatSkeletons = (events: readonly ChatSkeletonEvent[]) =>
  Array.filterMap(events, skeletonOf);
