import type { MemoryScope } from "./scope";
import { Schema } from "effect";

export const ProfileSummaryKindSchema = Schema.Literal("model", "fallback");

export type ProfileSummaryKind = typeof ProfileSummaryKindSchema.Type;

export interface ScopeProfile {
  readonly scope: MemoryScope;
  readonly displayName: string;
  readonly summary: string;
  readonly summaryKind: ProfileSummaryKind | null;
  readonly factsRevision: number;
  readonly summarizedRevision: number;
  readonly updatedAt: Date;
}
