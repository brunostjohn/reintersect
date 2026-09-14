import type { ConversationEventRow } from "./eventsToChatMessages";
import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Array, Option, Schema } from "effect";

export const PENDING_COMPACTION_VISIBILITY_MAX_MS = 1_200_000;

export interface CompactionRow {
  readonly eventId: string;
  readonly createdAt: number;
  readonly manual: boolean;
  readonly state: { status: "pending" } | { status: "done"; durationMs: number };
}

export const toCompactionRow = (event: ConversationEventRow): CompactionRow | null => {
  const { systemEvent } = event;

  if (!systemEvent || systemEvent.kind !== COMPACTION_SYSTEM_EVENT_KIND) return null;

  return Option.match(
    Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(systemEvent.data),
    {
      onNone: () => null,
      onSome: (data): CompactionRow => ({
        eventId: event.id,
        createdAt: systemEvent.createdAt,
        manual: systemEvent.actorId !== null,
        state:
          data.status === "done"
            ? { status: "done", durationMs: data.durationMs }
            : { status: "pending" },
      }),
    },
  );
};

const isTranscriptEvent = (event: ConversationEventRow) =>
  event.userMessage != null || event.assistantMessage != null;

const isCompletedCompaction = (event: ConversationEventRow) =>
  toCompactionRow(event)?.state.status === "done";

export const hasUncompactedHistory = (events: readonly ConversationEventRow[]) =>
  Option.match(
    Array.findLast(events, (event) => isTranscriptEvent(event) || toCompactionRow(event) !== null),
    { onNone: () => false, onSome: isTranscriptEvent },
  );

export const isLatestTurnCompacted = (events: readonly ConversationEventRow[]) =>
  Option.match(
    Array.findLast(events, (event) => event.userMessage != null || isCompletedCompaction(event)),
    { onNone: () => false, onSome: isCompletedCompaction },
  );
