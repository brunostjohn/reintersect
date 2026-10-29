import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, storyPassagePermalink } from "@reintersect/agent-memory";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer } from "effect";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { storyMemoryJobKey } from "./keys.ts";
import { recordStoryMemory, runStoryMemoryJob } from "./run.ts";

type StoryAudienceColumns = Pick<
  Prisma.StoryUncheckedCreateInput,
  "audienceKind" | "audienceTeamId" | "audiencePairAId" | "audiencePairBId"
>;

const WORKSPACE: StoryAudienceColumns = { audienceKind: "workspace" };

const UNSHARED_CHAT_ID = "story-memory-chat-unshared";

const STEERED_AT = new Date("2026-10-24T09:00:10.000Z");

const LATER = new Date("2026-10-24T10:00:10.000Z");

const BEFORE = "Ship it Friday.";

const AFTER = "Ship it Monday.";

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

const StoryMemoryTestLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
  ),
  MemorySchedulingNoop,
  SearchSyncNoop,
  BackgroundJobsTestLayer,
);

const seedWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;
  yield* db.memberAgentConversation.create({
    data: { id: UNSHARED_CHAT_ID, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
});

const seedStory = (audience: StoryAudienceColumns) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        emoji: "🚀",
        title: "Launch",
        createdByKind: "agent",
        ...audience,
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

interface SeedSteerOptions {
  readonly storyId: string;
  readonly gateKey?: string;
  readonly blockId?: string;
  readonly at?: Date;
  readonly afterText?: string | null;
}

const seedSteer = ({
  storyId,
  gateKey = "story",
  blockId = "b1",
  at = STEERED_AT,
  afterText = AFTER,
}: SeedSteerOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySteer.create({
      data: {
        id: `edit:${storyId}-${blockId}-${at.getTime()}`,
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        kind: "edit",
        memberId: BRUNO_MEMBER_ID,
        gateKey,
        blockId,
        region: "body",
        beforeText: BEFORE,
        afterText,
        createdAt: at,
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

const record = (steerId: string, text?: string) =>
  recordStoryMemory(text === undefined ? { steerId } : { steerId, text }).pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
  );

const memoriesOf = (steerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.findMany({
      where: { provenance: { some: { storySteerId: steerId } } },
      orderBy: { text: "asc" },
      select: {
        id: true,
        scopeKey: true,
        text: true,
        kind: true,
        provenance: {
          select: {
            sourceKind: true,
            sourceKey: true,
            storyId: true,
            storySteerId: true,
            externalUrl: true,
            authorMemberId: true,
          },
        },
        storyFacts: { select: { storyId: true, gateKind: true, gateKey: true, gateTeamId: true } },
      },
    }),
  );

const scopeKeysOf = (steerId: string) =>
  Effect.map(memoriesOf(steerId), (rows) => rows.map(({ scopeKey }) => scopeKey));

const memoryState = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.findUniqueOrThrow({
      where: { id: memoryId },
      select: {
        supersededById: true,
        supersededAt: true,
        storyFacts: { select: { memoryId: true } },
      },
    }),
  );

const retirements = Effect.map(
  scheduledStoryJobs("retract-memories", RetractMemoriesDefinition.payload),
  (jobs) => Array.map(jobs, ({ payload }) => payload.memoryIds),
);

const recordedMemoryId = (steerId: string, text?: string) =>
  Effect.map(record(steerId, text), (outcome) =>
    outcome.status === "succeeded" ? outcome.memoryId : "",
  );

describe("recordStoryMemory", () => {
  it.effect(
    "turns a correction in a workspace story into a workspace fact that links the passage",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId });

        const outcome = yield* record(steerId);
        const memories = yield* memoriesOf(steerId);

        expect(outcome).toMatchObject({ status: "succeeded", scopeKind: "workspace" });
        expect(memories).toStrictEqual([
          {
            id: expect.any(String),
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            text: "Launch: Ship it Monday.",
            kind: "knowledge",
            provenance: [
              {
                sourceKind: "storyEdit",
                sourceKey: `storyEdit:${steerId}`,
                storyId,
                storySteerId: steerId,
                externalUrl: storyPassagePermalink({ storyId, blockId: "b1" }),
                authorMemberId: BRUNO_MEMBER_ID,
              },
            ],
            storyFacts: [{ storyId, gateKind: "story", gateKey: "story", gateTeamId: null }],
          },
        ]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps an ungated correction in a circle story to that circle",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
        });
        const steerId = yield* seedSteer({ storyId });

        yield* record(steerId);

        expect(yield* scopeKeysOf(steerId)).toStrictEqual([`circle:${PRIVATE_CIRCLE_ID}`]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "files a correction in a private section under the section's circle and gate",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({
          storyId,
          gateKey: circleStoryGate(PRIVATE_CIRCLE_ID),
        });

        yield* record(steerId);

        const [memory] = yield* memoriesOf(steerId);

        expect(memory?.scopeKey).toBe(`circle:${PRIVATE_CIRCLE_ID}`);
        expect(memory?.storyFacts).toStrictEqual([
          {
            storyId,
            gateKind: "circle",
            gateKey: circleStoryGate(PRIVATE_CIRCLE_ID),
            gateTeamId: PRIVATE_CIRCLE_ID,
          },
        ]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "shares a correction between two people only with those two",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const steerId = yield* seedSteer({ storyId, gateKey: gate });

        yield* record(steerId);

        expect(yield* scopeKeysOf(steerId)).toStrictEqual([gate]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a personal correction to that person",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId, gateKey: memberStoryGate(FABIA_MEMBER_ID) });

        yield* record(steerId);

        expect(yield* scopeKeysOf(steerId)).toStrictEqual([`member:${FABIA_MEMBER_ID}`]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives a correction from an unshared agent chat to the chat's owner",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({
          storyId,
          gateKey: agentChatStoryGate(UNSHARED_CHAT_ID),
        });

        yield* record(steerId);

        expect(yield* scopeKeysOf(steerId)).toStrictEqual([`member:${BRUNO_MEMBER_ID}`]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "remembers nothing from a shared agent chat, since its readers differ",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId, gateKey: agentChatStoryGate(PRIVATE_CHAT_ID) });

        expect(yield* record(steerId)).toStrictEqual({
          status: "skipped",
          reason: "sharedAgentChat",
        });
        expect(yield* memoriesOf(steerId)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "remembers nothing a scope's members couldn't read in the story",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: SOLO_CIRCLE_ID,
        });
        const steerId = yield* seedSteer({
          storyId,
          gateKey: pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        });

        expect(yield* record(steerId)).toStrictEqual({
          status: "skipped",
          reason: "unreadableScope",
        });
        expect(yield* memoriesOf(steerId)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "remembers nothing for an external or connected circle",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const external = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: EXTERNAL_CIRCLE_ID,
        });
        const connected = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: CONNECTED_CIRCLE_ID,
        });
        const externalSteer = yield* seedSteer({ storyId: external });
        const connectedSteer = yield* seedSteer({ storyId: connected });

        expect(yield* record(externalSteer)).toStrictEqual({
          status: "skipped",
          reason: "circleUnavailable",
        });
        expect(yield* record(connectedSteer)).toStrictEqual({
          status: "skipped",
          reason: "circleUnavailable",
        });
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "writes one fact per steer however often the job runs, and repairs a lost story link",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId });

        const first = yield* record(steerId);
        const second = yield* record(steerId);

        yield* db.storyMemoryFact.deleteMany({ where: { storyId } });

        const repaired = yield* record(steerId);
        const memories = yield* memoriesOf(steerId);

        expect(second).toStrictEqual(first);
        expect(repaired).toStrictEqual(first);
        expect(memories).toHaveLength(1);
        expect(memories[0]?.storyFacts).toHaveLength(1);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "writes each distilled fact of a steer once, under its own key",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId });

        yield* record(steerId, "Ana owns the rollout.");
        yield* record(steerId, "The launch ships on Monday.");
        yield* record(steerId, "Ana owns the rollout.");

        const memories = yield* memoriesOf(steerId);

        expect(Array.map(memories, ({ text }) => text)).toStrictEqual([
          "Launch: Ana owns the rollout.",
          "Launch: The launch ships on Monday.",
        ]);
        expect(
          Array.map(memories, ({ provenance }) =>
            provenance[0]?.sourceKey.startsWith(`storyEdit:${steerId}:`),
          ),
        ).toStrictEqual([true, true]);
        expect(storyMemoryJobKey({ steerId, text: "Ana owns the rollout." })).toBe(
          storyMemoryJobKey({ steerId, text: "ana owns  the rollout." }),
        );
        expect(storyMemoryJobKey({ steerId })).toBe(steerId);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "remembers nothing from an edit that only changed spacing",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId, afterText: "Ship  it   Friday." });

        expect(yield* record(steerId)).toStrictEqual({ status: "skipped", reason: "no_fact" });
        expect(yield* memoriesOf(steerId)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips a steer that no longer exists",
    () =>
      Effect.gen(function* () {
        expect(yield* record("edit:story-gone-b1-1")).toStrictEqual({
          status: "skipped",
          reason: "steer_missing",
        });
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "does nothing while stories jobs are switched off",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const steerId = yield* seedSteer({ storyId });

        yield* runStoryMemoryJob({ steerId }).pipe(
          Effect.locally(MemoryFeatureGateOverride, true),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
        );

        expect(yield* memoriesOf(steerId)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("one live edit memory per passage", () => {
  it.effect(
    "supersedes the passage's earlier correction when it is edited again",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const earlier = yield* seedSteer({ storyId, afterText: "Ship it Friday at noon." });
        const later = yield* seedSteer({ storyId, at: LATER });

        const first = yield* recordedMemoryId(earlier);
        const second = yield* recordedMemoryId(later);
        const replaced = yield* memoryState(first);

        expect(second).not.toBe("");
        expect(replaced.supersededById).toBe(second);
        expect(replaced.supersededAt).toStrictEqual(LATER);
        expect(replaced.storyFacts).toStrictEqual([]);
        expect(yield* retirements).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "writes nothing for an older edit that runs after a newer one",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const earlier = yield* seedSteer({ storyId, afterText: "Ship it Friday at noon." });
        const later = yield* seedSteer({ storyId, at: LATER });

        const current = yield* recordedMemoryId(later);

        expect(yield* record(earlier)).toStrictEqual({ status: "skipped", reason: "newer_edit" });
        expect(yield* memoriesOf(earlier)).toStrictEqual([]);
        expect((yield* memoryState(current)).supersededAt).toBeNull();
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "retires the passage's correction when the passage is deleted",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const earlier = yield* seedSteer({ storyId });
        const first = yield* recordedMemoryId(earlier);
        const deletion = yield* seedSteer({ storyId, at: LATER, afterText: null });

        expect(first).not.toBe("");
        expect(yield* record(deletion)).toStrictEqual({ status: "retired", retired: 1 });
        expect(yield* retirements).toStrictEqual([[first]]);
        expect((yield* memoryState(first)).storyFacts).toStrictEqual([]);
        expect(yield* memoriesOf(deletion)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "retires an earlier correction it can't supersede because the passage moved scope",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const storyId = yield* seedStory(WORKSPACE);
        const earlier = yield* seedSteer({
          storyId,
          gateKey: circleStoryGate(PRIVATE_CIRCLE_ID),
          afterText: "Ship it Friday at noon.",
        });
        const later = yield* seedSteer({ storyId, at: LATER });

        const first = yield* recordedMemoryId(earlier);

        expect(yield* record(later)).toMatchObject({
          status: "succeeded",
          superseded: 0,
          retired: 1,
        });
        expect(yield* retirements).toStrictEqual([[first]]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a different passage's correction alone",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const other = yield* seedSteer({ storyId, blockId: "b2", afterText: "Ana owns QA." });
        const later = yield* seedSteer({ storyId, at: LATER });

        const kept = yield* recordedMemoryId(other);

        expect(yield* record(later)).toMatchObject({ status: "succeeded", superseded: 0 });
        expect((yield* memoryState(kept)).supersededAt).toBeNull();
        expect(yield* retirements).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves distilled facts on the passage alone",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory(WORKSPACE);
        const earlier = yield* seedSteer({ storyId, afterText: "Ship it Friday at noon." });
        const later = yield* seedSteer({ storyId, at: LATER });

        const distilled = yield* recordedMemoryId(earlier, "Ana owns the rollout.");

        yield* record(later);

        expect((yield* memoryState(distilled)).supersededAt).toBeNull();
      }).pipe(Effect.provide(StoryMemoryTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
