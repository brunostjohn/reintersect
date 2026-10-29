import type { Prisma } from "@reintersect/database";
import { Data, type Option } from "effect";

export const STORY_AGENT_RUN_SELECT = {
  id: true,
  storyId: true,
  memberId: true,
  kind: true,
  state: true,
  promptBlockId: true,
  anchor: true,
  instruction: true,
  gateKey: true,
  retryOfRunId: true,
  attempt: true,
  segmentBlockIds: true,
  writeIds: true,
  undoRequestedAt: true,
  settledAt: true,
  createdAt: true,
  finishedAt: true,
  story: { select: { organizationId: true, audienceTeamId: true } },
  member: { select: { userId: true } },
} satisfies Prisma.StoryAgentRunSelect;

export type StoryAgentRunRecord = Prisma.StoryAgentRunGetPayload<{
  select: typeof STORY_AGENT_RUN_SELECT;
}>;

export const STORY_AGENT_RUN_ERRORS = [
  "blockMissing",
  "blockChanged",
  "gateChanged",
  "unsupported",
  "model",
  "collab",
  "conflict",
  "invalid",
  "abandoned",
] as const;

export type StoryAgentRunError = (typeof STORY_AGENT_RUN_ERRORS)[number];

export interface StoryRunMetrics {
  readonly sentences: number;
  readonly citations: number;
  readonly firstTextAt: Option.Option<number>;
  readonly voiceRewritten: boolean;
}

export type StoryRunOutcome = Data.TaggedEnum<{
  Applied: {
    readonly segmentBlockIds: ReadonlyArray<string>;
    readonly writeIds: ReadonlyArray<string>;
    readonly metrics: StoryRunMetrics;
  };
  Empty: { readonly metrics: StoryRunMetrics };
  Failed: { readonly reason: StoryAgentRunError; readonly metrics: StoryRunMetrics };
  Stopped: Record<never, never>;
}>;

export const StoryRunOutcome = Data.taggedEnum<StoryRunOutcome>();

export interface StoryRunCall {
  readonly model: string;
  readonly promptVersion: string;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly steps: number;
  readonly toolCalls: number;
  readonly repaired: boolean;
}
