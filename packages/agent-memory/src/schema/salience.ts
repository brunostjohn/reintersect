import { Schema } from "effect";

export const MemorySalienceSchema = Schema.Literal("core", "useful", "detail");

export type MemorySalience = typeof MemorySalienceSchema.Type;

export const MEMORY_SALIENCES = MemorySalienceSchema.literals;

export const DEFAULT_MEMORY_SALIENCE: MemorySalience = "detail";

export const MAX_CORE_MEMORIES_PER_RUN = 10;

export const MEMORY_SALIENCE_RANK: Record<MemorySalience, number> = {
  core: 0,
  useful: 1,
  detail: 2,
};
