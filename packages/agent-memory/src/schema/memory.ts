import type { MemoryKind } from "./kind";
import type { MemoryProvenanceRow } from "./provenance";
import type { MemorySalience } from "./salience";
import type { MemoryScope } from "./scope";
import { Schema } from "effect";

export const MemoryStatusSchema = Schema.Literal("current", "superseded", "forgotten");

export type MemoryStatus = typeof MemoryStatusSchema.Type;

export const MEMORY_STATUSES = MemoryStatusSchema.literals;

export const ExtractedMemoryTagSchema = Schema.Literal("answer_style");

export const MemoryTagSchema = Schema.Literal(
  ...ExtractedMemoryTagSchema.literals,
  "call_note",
  "counterpart_promise",
  "counterpart_fact",
  "told_counterpart",
);

export type MemoryTag = typeof MemoryTagSchema.Type;

export const MEMORY_TEXT_MAX_CHARS = 700;

export type MemoryRetractionReason = "source_removed";

export const memoryStatus = ({
  supersededAt,
  forgottenAt,
}: {
  readonly supersededAt: Date | null;
  readonly forgottenAt: Date | null;
}) => {
  if (forgottenAt !== null) return "forgotten" as const;

  return supersededAt === null ? ("current" as const) : ("superseded" as const);
};

export interface MemoryRow {
  readonly id: string;
  readonly organizationId: string;
  readonly scope: MemoryScope;
  readonly kind: MemoryKind;
  readonly text: string;
  readonly salience: MemorySalience;
  readonly contentHash: string;
  readonly aboutMemberId: string | null;
  readonly validUntil: Date | null;
  readonly dueAt: Date | null;
  readonly keptAt: Date | null;
  readonly tag: MemoryTag | null;
  readonly lastUsedAt: Date | null;
  readonly useCount: number;
  readonly extractionVersion: string | null;
  readonly supersededById: string | null;
  readonly supersededAt: Date | null;
  readonly forgottenAt: Date | null;
  readonly forgottenByMemberId: string | null;
  readonly retractedReason: MemoryRetractionReason | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type MemoryRecordedRow = MemoryRow & {
  readonly provenance: ReadonlyArray<MemoryProvenanceRow>;
};
