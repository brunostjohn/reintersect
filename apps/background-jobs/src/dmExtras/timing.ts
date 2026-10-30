import type { WaitingEvidence } from "@reintersect/chat-structuring/status";
import type { DmWindowRow } from "./load.ts";
import type { DmWaitingMark } from "./structure.ts";
import type { StructureTiming } from "./types.ts";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { Array, Duration, HashMap, HashSet, Option, pipe } from "effect";
import { isImportedRow } from "./load.ts";

const importedIdsOf = (rows: ReadonlyArray<DmWindowRow>) =>
  HashSet.fromIterable(
    Array.filterMap(rows, (row) => Option.liftPredicate(row.id, () => isImportedRow(row))),
  );

export interface TimedWaitingOptions {
  readonly timing: StructureTiming;
  readonly evidence: ReadonlyArray<WaitingEvidence>;
  readonly rows: ReadonlyArray<DmWindowRow>;
  readonly nowMs: number;
}

export const timedWaiting = ({ timing, evidence, rows, nowMs }: TimedWaitingOptions) => {
  const times = HashMap.fromIterable(
    Array.map(rows, ({ id, createdAt }) => [id, createdAt.getTime()] as const),
  );
  const imported = importedIdsOf(rows);
  const atOf = (messageId: string) => Option.getOrElse(HashMap.get(times, messageId), () => nowMs);
  const staleBefore = nowMs - Duration.toMillis(QUIET_AFTER);
  const kept = Array.filter(evidence, ({ messageIds }) => {
    const latest = Array.lastNonEmpty(messageIds);

    return !HashSet.has(imported, latest) || atOf(latest) >= staleBefore;
  });
  const earliestMs = Array.reduce(
    Array.flatMap(kept, ({ messageIds }) => messageIds),
    nowMs,
    (earliest, messageId) => Math.min(earliest, atOf(messageId)),
  );

  return { evidence: kept, waitingFromMs: timing === "history" ? earliestMs : nowMs };
};

export interface AgreedAtOptions {
  readonly timing: StructureTiming;
  readonly reachedAtMs: number;
  readonly rows: ReadonlyArray<DmWindowRow>;
  readonly nowMs: number;
}

export const agreedAtOf = ({ timing, reachedAtMs, rows, nowMs }: AgreedAtOptions) => {
  const importedThroughMs = pipe(
    Array.filter(rows, isImportedRow),
    Array.last,
    Option.map(({ createdAt }) => createdAt.getTime()),
  );
  const historical =
    timing === "history" ||
    Option.exists(importedThroughMs, (throughMs) => reachedAtMs <= throughMs);

  return historical ? reachedAtMs : nowMs;
};

export const liveMarks = (
  marks: ReadonlyArray<DmWaitingMark>,
  rows: ReadonlyArray<DmWindowRow>,
) => {
  const imported = importedIdsOf(rows);

  return Array.filter(marks, ({ evidenceMessageId }) => !HashSet.has(imported, evidenceMessageId));
};
