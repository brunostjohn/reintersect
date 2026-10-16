import type { AppBuilderGrantSchema } from "./schemas";

export type AppBuilderGrant = typeof AppBuilderGrantSchema.Type;

export interface AgentPreviewDeploy {
  readonly conversationId: string;
  readonly versionId: string;
}
