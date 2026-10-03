import type { ConversationEventRow } from "./eventsToChatMessages";
import {
  COMPACTION_SYSTEM_EVENT_KIND,
  MANUAL_COMPACTION_STALE_MS,
} from "@reintersect/database/browser";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Array, Option, Schema } from "effect";

export interface CompactionRow {
  readonly eventId: string;
  readonly createdAt: number;
  readonly heartbeatAt: number;
  readonly manual: boolean;
  readonly state: { status: "pending" } | { status: "done"; durationMs: number };
}

interface CompactionRowVisibilityOptions {
  row: CompactionRow | null | undefined;
  working: boolean;
  nowMs: number;
}

export const isCompactionRowVisible = ({ row, working, nowMs }: CompactionRowVisibilityOptions) =>
  row != null &&
  (row.state.status === "done" ||
    (working && nowMs - row.heartbeatAt < MANUAL_COMPACTION_STALE_MS));

interface PendingCompactionExpiryOptions {
  rows: readonly (CompactionRow | null)[];
  nowMs: number;
}

export const nextPendingCompactionExpiry = ({ rows, nowMs }: PendingCompactionExpiryOptions) => {
  const expiry = rows.reduce((earliest, row) => {
    if (row?.state.status !== "pending") return earliest;

    const deadline = row.heartbeatAt + MANUAL_COMPACTION_STALE_MS;

    return deadline > nowMs ? Math.min(earliest, deadline) : earliest;
  }, Number.POSITIVE_INFINITY);

  return Number.isFinite(expiry) ? expiry : null;
};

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
        heartbeatAt: systemEvent.updatedAt,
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
