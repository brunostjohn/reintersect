import type { AgentCodingSessionHost } from "@reintersect/database";
import { Schema } from "effect";

export const CODING_SESSION_HOSTS = [
  "claudeCode",
  "cursor",
  "codex",
  "opencode",
  "other",
] as const satisfies ReadonlyArray<AgentCodingSessionHost>;

export const CodingSessionHostSchema = Schema.Literal(...CODING_SESSION_HOSTS);

export const WorkspaceCodingMemorySchema = Schema.Struct({
  enabled: Schema.Boolean,
  repositories: Schema.Array(
    Schema.Struct({
      repositoryId: Schema.String,
      fullName: Schema.String,
      branchCount: Schema.Number,
      sessionCount: Schema.Number,
      contributorCount: Schema.Number,
      lastActivityAt: Schema.Number,
      hosts: Schema.Array(
        Schema.Struct({
          host: CodingSessionHostSchema,
          sessionCount: Schema.Number,
        }),
      ),
    }),
  ),
  totals: Schema.Struct({
    contributorCount: Schema.Number,
    repositoryCount: Schema.Number,
    sessionCount: Schema.Number,
  }),
});

export type WorkspaceCodingMemory = Schema.Schema.Type<typeof WorkspaceCodingMemorySchema>;
