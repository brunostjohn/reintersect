import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEvent } from "./types";
import { turnIdOf } from "./transcriptEntries";

interface AgentMessageViewOptions {
  events: readonly AgentEvent[] | undefined;
  targetPage: readonly AgentEvent[] | undefined;
  targetEvent: AgentEvent | undefined;
  liveMessages: readonly AgentUIMessage[];
}

export const buildAgentMessageView = ({
  events,
  targetPage,
  targetEvent,
  liveMessages,
}: AgentMessageViewOptions) => {
  const chronologicalEvents = [
    ...(events ?? []),
    ...(targetPage ?? []),
    ...(targetEvent ? [targetEvent] : []),
  ]
    .filter(
      (event, index, all) => all.findIndex((candidate) => candidate.id === event.id) === index,
    )
    .sort((left, right) => left.sortPath.localeCompare(right.sortPath));
  const persistedMessages = chronologicalEvents.flatMap((event): AgentUIMessage[] => {
    if (event.userMessage)
      return [
        {
          id: event.userMessage.id,
          role: "user",
          parts: [{ type: "data-userContent", data: event.userMessage.content }],
        } as unknown as AgentUIMessage,
      ];
    return event.assistantMessage && event.parentId == null
      ? [event.assistantMessage.message as unknown as AgentUIMessage]
      : [];
  });
  const knownIds = new Set([
    ...persistedMessages.map((message) => message.id),
    ...chronologicalEvents.flatMap((event) => turnIdOf(event) ?? []),
  ]);

  return {
    chronologicalEvents,
    persistedMessages,
    liveById: new Map(liveMessages.map((message) => [message.id, message])),
    liveOnlyMessages: liveMessages.filter((message) => !knownIds.has(message.id)),
  };
};
