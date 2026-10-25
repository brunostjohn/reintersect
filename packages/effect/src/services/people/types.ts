import type { PersonMergeReason } from "@reintersect/database/generatedClient";

export interface UpsertPersonByEmailOptions {
  readonly organizationId: string;
  readonly email: string;
  readonly name: string;
  readonly domain?: string | null;
}

export interface CreateExternalPersonOptions {
  readonly organizationId: string;
  readonly name: string;
  readonly email?: string | null;
  readonly domain?: string | null;
  readonly createdById: string | null;
}

export interface MergePersonsOptions {
  readonly organizationId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly mergedById: string | null;
}

export interface MergePersonsResult {
  readonly rootId: string;
  readonly affectedCallIds: ReadonlyArray<string>;
  readonly affectedMemoIds: ReadonlyArray<string>;
}

export interface PersonMergeCandidate {
  readonly personId: string;
  readonly reason: PersonMergeReason;
  readonly score: number;
}
