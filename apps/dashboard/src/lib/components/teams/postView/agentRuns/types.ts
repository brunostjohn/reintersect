import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ExecuteRun = NonNullable<
  QueryResultType<typeof queries.ai.conversationsForPost>
>[number];

export type RunPhase = "queued" | "running" | "awaiting" | "failed" | "settled";
