import { Match, Schema } from "effect";

export const MemoryKindSchema = Schema.Literal(
  "personal",
  "preference",
  "profile",
  "work_state",
  "knowledge",
  "commitment",
  "decision",
);

export type MemoryKind = typeof MemoryKindSchema.Type;

export const MEMORY_KINDS = MemoryKindSchema.literals;

export const REPOSITORY_MEMORY_KINDS = [
  "knowledge",
  "work_state",
  "decision",
] as const satisfies ReadonlyArray<MemoryKind>;

export const EXPIRING_MEMORY_KINDS = [
  "work_state",
  "commitment",
] as const satisfies ReadonlyArray<MemoryKind>;

export const DUE_MEMORY_KINDS = [
  "commitment",
  "work_state",
] as const satisfies ReadonlyArray<MemoryKind>;

export const kindLabel = Match.type<MemoryKind>().pipe(
  Match.when("personal", () => "personal"),
  Match.when("preference", () => "preference"),
  Match.when("profile", () => "profile"),
  Match.when("work_state", () => "work state"),
  Match.when("knowledge", () => "knowledge"),
  Match.when("commitment", () => "commitment"),
  Match.when("decision", () => "decision"),
  Match.exhaustive,
);

export const MEMORY_RECENCY_HALF_LIFE_DAYS: Record<MemoryKind, number> = {
  work_state: 14,
  commitment: 30,
  personal: 120,
  preference: 180,
  profile: 180,
  knowledge: 365,
  decision: 730,
};
