import type { ChatImportHistoryRow } from "$lib/components/chatImport/types";
import type { ExportSummary } from "./types";
import { Array, Number, Option } from "effect";

type ExportPartRow = ChatImportHistoryRow["exportParts"][number];

const FINISHED_PART_STATUSES: ReadonlyArray<ExportPartRow["status"]> = ["imported", "failed"];

export const exportSummary = (rows: ReadonlyArray<ChatImportHistoryRow>): ExportSummary => {
  const uploaded = Array.flatMap(rows, (row) =>
    Array.filterMap(row.exportParts, (part) =>
      Option.map(Option.fromNullable(part.uploadedAt), (uploadedAt) => ({
        part,
        uploadedAt,
        provider: row.provider,
        importActive: row.status === "active",
      })),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(uploaded)) return { kind: "none" };

  const stored = Array.filter(uploaded, ({ part }) => part.objectDeletedAt === null);

  return {
    kind: "uploaded",
    provider: Array.headNonEmpty(uploaded).provider,
    parts: Array.map(uploaded, ({ part, uploadedAt }) => ({
      id: part.id,
      fileName: part.fileName,
      sizeBytes: part.sizeBytes,
      uploadedAt,
      deletedAt: part.objectDeletedAt,
      failed: part.status === "failed",
    })),
    storedFiles: stored.length,
    storedBytes: Number.sumAll(Array.map(stored, ({ part }) => part.sizeBytes)),
    importIds: Array.dedupe(Array.map(uploaded, ({ part }) => part.importId)),
    storedImportIds: Array.dedupe(Array.map(stored, ({ part }) => part.importId)),
    stillReading: Array.some(
      stored,
      ({ part, importActive }) =>
        importActive && !Array.contains(FINISHED_PART_STATUSES, part.status),
    ),
  };
};
