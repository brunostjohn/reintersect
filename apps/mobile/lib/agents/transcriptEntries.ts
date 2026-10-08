import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Array, Option } from "effect";

export interface EntryEvent {
  id: string;
  parentId?: string | null;
  userMessage?: { id: string } | null;
  assistantMessage?: { id: string } | null;
  assistantSegment?: { assistantMessageId: string } | null;
}

export interface TurnEntry<E extends EntryEvent> {
  kind: "turn";
  key: string;
  messageId: string;
  head: E | undefined;
  segments: readonly E[];
  eventIds: readonly string[];
}

export type TranscriptEntry<E extends EntryEvent> =
  | { kind: "event"; key: string; event: E }
  | TurnEntry<E>
  | { kind: "live"; key: string; message: AgentUIMessage };

export const turnIdOf = (event: EntryEvent) =>
  event.assistantSegment?.assistantMessageId ??
  (event.parentId == null ? event.assistantMessage?.id : undefined);

interface TranscriptEntriesOptions<E extends EntryEvent> {
  events: readonly E[];
  liveMessages: readonly AgentUIMessage[];
}

const turnEntry = <E extends EntryEvent>(
  messageId: string,
  members: readonly E[],
): TurnEntry<E> => ({
  kind: "turn",
  key: messageId,
  messageId,
  head: Array.findFirst(members, (event) => event.assistantSegment == null).pipe(
    Option.getOrUndefined,
  ),
  segments: Array.filter(members, (event) => event.assistantSegment != null),
  eventIds: Array.map(members, ({ id }) => id),
});

export const transcriptEntries = <E extends EntryEvent>({
  events,
  liveMessages,
}: TranscriptEntriesOptions<E>) => {
  const members = Array.groupBy(
    Array.filter(events, (event) => turnIdOf(event) !== undefined),
    (event) => turnIdOf(event) ?? "",
  );
  const persisted = Array.filterMap(events, (event): Option.Option<TranscriptEntry<E>> => {
    const turnId = turnIdOf(event);

    if (turnId === undefined) return Option.some({ kind: "event", key: event.id, event });

    const group = members[turnId] ?? [];

    return group[0] === event ? Option.some(turnEntry(turnId, group)) : Option.none();
  });
  const known = new Set([
    ...Object.keys(members),
    ...Array.filterMap(events, ({ userMessage }) => Option.fromNullable(userMessage?.id)),
  ]);
  const live = Array.filterMap(liveMessages, (message): Option.Option<TranscriptEntry<E>> => {
    if (known.has(message.id)) return Option.none();
    if (message.role === "assistant") return Option.some(turnEntry<E>(message.id, []));

    return Option.some({ kind: "live", key: message.id, message });
  });

  return [...persisted, ...live];
};
