import type { MemoryEntityType } from "./entity";
import type { MemoryKind } from "./kind";
import type { MemoryRecordedRow, MemoryTag } from "./memory";
import type { MemoryProvenanceInput } from "./provenance";
import type { MemorySalience } from "./salience";
import type { MemoryScope } from "./scope";

export interface MemoryEntityAliasWrite {
  readonly alias: string;
  readonly normalized: string;
}

export interface MemoryEntityWrite {
  readonly name: string;
  readonly normalizedName: string;
  readonly type: MemoryEntityType;
  readonly memberId: string | null;
  readonly personId?: string | null;
  readonly aliases: ReadonlyArray<MemoryEntityAliasWrite>;
}

export interface MemoryRelationWrite {
  readonly subjectName: string;
  readonly subjectNormalized: string;
  readonly relation: string;
  readonly objectName: string;
  readonly objectNormalized: string;
}

export interface MemoryWrite {
  readonly scope: MemoryScope;
  readonly kind: MemoryKind;
  readonly text: string;
  readonly salience: MemorySalience;
  readonly aboutMemberId: string | null;
  readonly validUntil: Date | null;
  readonly dueAt: Date | null;
  readonly tag: MemoryTag | null;
  readonly provenance: ReadonlyArray<MemoryProvenanceInput>;
  readonly entities: ReadonlyArray<MemoryEntityWrite>;
  readonly relations: ReadonlyArray<MemoryRelationWrite>;
  readonly extractionVersion: string | null;
  readonly recordedAt: Date;
}

export type MemoryRecordOperation =
  | { readonly operation: "add"; readonly memory: MemoryWrite }
  | {
      readonly operation: "supersede";
      readonly supersedesId: string;
      readonly memory: MemoryWrite;
    };

export interface MemorySupersession {
  readonly previousId: string;
  readonly newId: string;
}

export interface MemoryRecordResult {
  readonly added: ReadonlyArray<MemoryRecordedRow>;
  readonly superseded: ReadonlyArray<MemorySupersession>;
  readonly skippedDuplicate: number;
  readonly blockedByForget: number;
  readonly droppedSecret: number;
  readonly supersedeRaced: number;
  readonly touchedScopes: ReadonlyArray<MemoryScope>;
}
