import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import { AgentMemory, memoryScopeColumns } from "@reintersect/agent-memory";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const SearchSyncNoop = Layer.succeed(SearchSyncScheduler, {
  scheduleAgentConversationMessagesSync: () => Effect.void,
  schedulePostSync: () => Effect.void,
  schedulePostDecisionSync: () => Effect.void,
  scheduleMemorySync: () => Effect.void,
  scheduleMemoriesSync: () => Effect.void,
  scheduleAssetSync: () => Effect.void,
  scheduleCallTranscriptSync: () => Effect.void,
  scheduleLinkSync: () => Effect.void,
});

export const NarrowingTestLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
  ),
  MemorySchedulingNoop,
  SearchSyncNoop,
  BackgroundJobsTestLayer,
);

const OBSERVED_AT = new Date("2026-10-24T09:00:00.000Z");

export const WORKSPACE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

export const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId,
});

export type ProvenanceSeed = Omit<
  Prisma.AgentMemoryProvenanceUncheckedCreateWithoutMemoryInput,
  "observedAt"
>;

export const fromPost = (postId: string): ProvenanceSeed => ({
  sourceKind: "post",
  sourceKey: `post:${postId}`,
  postId,
});

export const fromChat = (conversationId: string): ProvenanceSeed => ({
  sourceKind: "agentConversation",
  sourceKey: `agentConversation:${conversationId}`,
  conversationId,
});

export const rememberedIn = (conversationId: string): ProvenanceSeed => ({
  sourceKind: "manual",
  sourceKey: `manual:${conversationId}`,
  conversationId,
});

export interface SeedMemoryOptions {
  readonly id: string;
  readonly scope: MemoryScope;
  readonly provenance: ReadonlyArray<ProvenanceSeed>;
}

export const seedMemory = Effect.fn("test.sourceNarrowing.seedMemory")(function* ({
  id,
  scope,
  provenance,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      ...memoryScopeColumns(scope),
      kind: "knowledge",
      text: `Memory ${id}.`,
      contentHash: id,
      provenance: { create: Array.map(provenance, (row) => ({ ...row, observedAt: OBSERVED_AT })) },
    },
    select: { id: true },
  });
});

export interface SeedChatOptions {
  readonly id: string;
  readonly sharedWith: ReadonlyArray<string>;
}

export const seedChat = ({ id, sharedWith }: SeedChatOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversation.create({
      data: {
        id,
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        sharedWithCircles: {
          create: Array.map(sharedWith, (teamId) => ({ teamId, permission: "read" as const })),
        },
      },
      select: { id: true },
    }),
  );

export const scopeKeyOf = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.agentMemory.findUniqueOrThrow({ where: { id: memoryId }, select: { scopeKey: true } }),
      ({ scopeKey }) => scopeKey,
    ),
  );

export const retirementRequests = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.flatMap(jobs, (job) =>
      job.jobId === "retract-memories" ? [Array.sort(job.payload.memoryIds, Order.string)] : [],
    ),
  ),
);

export const WORKSPACE_KEY = `workspace:${REINTERSECT_ORG_ID}`;
