import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryCollabWriteOptions } from "#stories/collab/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  pairStoryGate,
  STORY_UNGATED_KEY,
  StoryAudience,
} from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order, Ref } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryCollabUnavailableError } from "#stories/collab/errors";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { instantSleepClock } from "#stories/interactive/testFixtures";
import { mergedSteerId } from "#stories/merge/commit";
import { conversationUnitKey } from "#stories/units/types";
import { promoteStory, promotionWriteId } from "./promote.ts";
import { PromotionOutcome } from "./types.ts";

const AT = new Date("2026-10-06T09:00:00.000Z");

const CIRCLE = circleStoryGate(PRIVATE_CIRCLE_ID);

const PAIR = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const WORKSPACE = StoryAudience.Workspace();

const PRIVATE = StoryAudience.Gated({ gate: CIRCLE });

const ungated = {
  gateKind: "story",
  gateKey: STORY_UNGATED_KEY,
  gateTeamId: null,
  state: "active",
};

const inCircle = {
  gateKind: "circle",
  gateKey: CIRCLE,
  gateTeamId: PRIVATE_CIRCLE_ID,
  state: "active",
};

const bySourceKey = Order.mapInput(
  Order.string,
  (row: { readonly sourceKey: string }) => row.sourceKey,
);

interface SourceFixture {
  readonly storyId: string;
  readonly postId: string;
  readonly gate: StoryGate | null;
  readonly state?: "active" | "removed";
}

const seedSource = ({ storyId, postId, gate, state = "active" }: SourceFixture) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: conversationUnitKey(postId),
        postId,
        ...gateColumns(gate),
        assignedBy: "machine",
        assignedRule: "cluster",
        score: 0.8,
        state,
        occurredAt: AT,
        lastActivityAt: AT,
      },
    }),
  );

const seedWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;

  const [w1, w2, w3] = yield* Effect.all(
    Array.makeBy(3, () => seedConversation(ALL_HANDS_TEAM_ID)),
  );
  const [s1, s2, s3] = yield* Effect.all(
    Array.makeBy(3, () => seedConversation(PRIVATE_CIRCLE_ID)),
  );

  const workspace = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Digest windows",
      createdByKind: "agent",
      themeProfile: { create: { centroid: [1, 0], unitCount: 2 } },
    },
  });
  const circle = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "circle",
      audienceTeamId: PRIVATE_CIRCLE_ID,
      title: "Digest rollout",
      createdByKind: "agent",
      themeProfile: { create: { centroid: [0, 1], unitCount: 2 } },
    },
  });

  yield* Effect.forEach(
    [
      { storyId: workspace.id, postId: w1, gate: null },
      { storyId: workspace.id, postId: w2, gate: null },
      { storyId: circle.id, postId: s1, gate: CIRCLE },
      { storyId: circle.id, postId: s2, gate: CIRCLE },
      { storyId: circle.id, postId: s3, gate: CIRCLE, state: "removed" as const },
      { storyId: circle.id, postId: w1, gate: null },
      { storyId: circle.id, postId: w3, gate: null },
    ],
    seedSource,
  );
  yield* db.storySteer.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        storyId: circle.id,
        kind: "rename",
        memberId: BRUNO_MEMBER_ID,
        gateKey: STORY_UNGATED_KEY,
        beforeText: "Digest stuff",
        afterText: "Digest rollout",
        createdAt: new Date("2026-10-07T09:00:00.000Z"),
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        storyId: circle.id,
        kind: "edit",
        memberId: FABIA_MEMBER_ID,
        gateKey: PAIR,
        blockId: "p1",
        anchor: { quote: "only us" },
        afterText: "only us",
        createdAt: new Date("2026-10-08T09:00:00.000Z"),
      },
    ],
  });

  return { workspaceId: workspace.id, circleId: circle.id, w1, w2, w3, s1, s2, s3 };
});

const seedDoc = (title: string) => storyDocJson(title, paragraph("p1", text(`${title} so far`)));

interface StoryDocFixture {
  readonly storyId: string;
  readonly absorbedIntoStoryId: string | null;
}

const seedStoryDoc = ({ storyId, absorbedIntoStoryId }: StoryDocFixture) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyDoc.create({
      data: {
        storyId,
        secretSalt: "promote-salt",
        lensVersion: 1,
        schemaFingerprint: "promote-test",
        absorbedIntoStoryId,
      },
    }),
  );

interface UnavailableWritesOptions {
  readonly failures: number;
  readonly onFailure?: Effect.Effect<void>;
}

const unavailableWrites = ({ failures, onFailure = Effect.void }: UnavailableWritesOptions) =>
  Effect.gen(function* () {
    const memory = yield* makeStoryCollabClientMemory;
    const delegate = yield* Effect.provide(StoryCollabClient, memory.layer);
    const attempts = yield* Ref.make(Array.empty<string>());

    const write = (options: StoryCollabWriteOptions) =>
      Ref.modify(
        attempts,
        (made) =>
          [made.length < failures, Array.append(made, options.request.origin.writeId)] as const,
      ).pipe(
        Effect.flatMap((fails) =>
          Effect.if(fails, {
            onTrue: () =>
              onFailure.pipe(
                Effect.zipRight(
                  Effect.fail(
                    new StoryCollabUnavailableError({
                      storyId: options.storyId,
                      reason: "ownerUnavailable",
                    }),
                  ),
                ),
              ),
            onFalse: () => delegate.write(options),
          }),
        ),
      );

    return {
      memory,
      attempts: Ref.get(attempts),
      layer: Layer.succeed(
        StoryCollabClient,
        StoryCollabClient.make({ write, read: delegate.read }),
      ),
    };
  });

const instantRetries = Effect.withClock(instantSleepClock(AT.getTime()));

describe("promoteStory", () => {
  it.effect(
    "moves an applied absorb into the workspace story without widening any gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: seedDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: seedDoc("Digest rollout") });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(memory.layer));

        const requests = yield* memory.requests;
        const core = yield* memory.core(world.workspaceId);
        const sources = yield* db.storySource.findMany({
          where: { storyId: world.workspaceId },
          select: { sourceKey: true, gateKind: true, gateKey: true, gateTeamId: true, state: true },
        });
        const steers = yield* db.storySteer.findMany({
          where: { storyId: world.workspaceId },
          orderBy: { createdAt: "asc" },
        });
        const kept = yield* db.storySteer.count({ where: { storyId: world.circleId } });
        const merged = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });
        const profile = yield* db.storyThemeProfile.findUniqueOrThrow({
          where: { storyId: world.workspaceId },
        });

        expect(outcome).toStrictEqual(
          PromotionOutcome.Promoted({ storyId: world.workspaceId, sources: 3, steers: 2 }),
        );
        expect(requests).toStrictEqual([
          {
            _tag: "write",
            storyId: world.workspaceId,
            request: {
              origin: {
                kind: "agent",
                writeId: promotionWriteId(world.circleId, world.workspaceId),
                passGate: CIRCLE,
                revisionId: null,
                steerId: null,
                requestedByMemberId: null,
              },
              ops: [{ _tag: "absorbStory", fromStoryId: world.circleId, gate: CIRCLE }],
              durability: "persisted",
            },
          },
        ]);
        expect(
          Option.map(core, (doc) =>
            Array.some(
              doc.children,
              (block) =>
                block.type.name === STORY_NODE.privateSection && block.attrs.gate === CIRCLE,
            ),
          ),
        ).toStrictEqual(Option.some(true));
        expect(Array.sort(sources, bySourceKey)).toStrictEqual(
          Array.sort(
            [
              { sourceKey: conversationUnitKey(world.w1), ...ungated },
              { sourceKey: conversationUnitKey(world.w2), ...ungated },
              { sourceKey: conversationUnitKey(world.s1), ...inCircle },
              { sourceKey: conversationUnitKey(world.s2), ...inCircle },
              { sourceKey: conversationUnitKey(world.w3), ...inCircle },
            ],
            bySourceKey,
          ),
        );
        expect(
          Array.map(steers, ({ kind, gateKey, beforeText, anchor, distilledAt }) => ({
            kind,
            gateKey,
            beforeText,
            anchor,
            distilledAt,
          })),
        ).toStrictEqual([
          {
            kind: "rename",
            gateKey: CIRCLE,
            beforeText: "Digest stuff",
            anchor: null,
            distilledAt: null,
          },
          {
            kind: "edit",
            gateKey: PAIR,
            beforeText: null,
            anchor: { quote: "only us" },
            distilledAt: null,
          },
        ]);
        expect(kept).toBe(2);
        expect(merged.mergedIntoStoryId).toBe(world.workspaceId);
        expect(profile).toMatchObject({ centroid: [0.5, 0.5], unitCount: 4 });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "changes nothing when the absorb is rejected",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: seedDoc("Digest windows") });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(memory.layer));

        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const steers = yield* db.storySteer.count({ where: { storyId: world.workspaceId } });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(PromotionOutcome.Rejected({ reason: "blockNotFound" }));
        expect(sources).toBe(2);
        expect(steers).toBe(0);
        expect(story.mergedIntoStoryId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips without writing when the workspace story's owner can't be reached",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(memory.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(PromotionOutcome.Skipped({ reason: "unavailable" }));
        expect(story.mergedIntoStoryId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "retries an unavailable absorb with the same write id and promotes once it lands",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const collab = yield* unavailableWrites({ failures: 2 });

        yield* collab.memory.seed({ storyId: world.workspaceId, doc: seedDoc("Digest windows") });
        yield* collab.memory.seed({ storyId: world.circleId, doc: seedDoc("Digest rollout") });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(collab.layer), instantRetries);

        const attempts = yield* collab.attempts;
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(
          PromotionOutcome.Promoted({ storyId: world.workspaceId, sources: 3, steers: 2 }),
        );
        expect(attempts).toStrictEqual(
          Array.makeBy(3, () => promotionWriteId(world.circleId, world.workspaceId)),
        );
        expect(story.mergedIntoStoryId).toBe(world.workspaceId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "restores the retired private story when no attempt reaches its workspace story",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const collab = yield* unavailableWrites({ failures: Number.POSITIVE_INFINITY });

        yield* seedStoryDoc({ storyId: world.circleId, absorbedIntoStoryId: world.workspaceId });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(collab.layer), instantRetries);

        const attempts = yield* collab.attempts;
        const doc = yield* db.storyDoc.findUniqueOrThrow({
          where: { storyId: world.circleId },
          select: { absorbedIntoStoryId: true },
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(PromotionOutcome.Skipped({ reason: "unavailable" }));
        expect(attempts).toHaveLength(5);
        expect(doc.absorbedIntoStoryId).toBeNull();
        expect(story.mergedIntoStoryId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "finishes the promotion when the workspace story persisted the absorb but never answered",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const collab = yield* unavailableWrites({ failures: Number.POSITIVE_INFINITY });

        yield* seedStoryDoc({ storyId: world.circleId, absorbedIntoStoryId: world.workspaceId });
        yield* seedStoryDoc({ storyId: world.workspaceId, absorbedIntoStoryId: null });
        yield* db.storyDocUpdate.create({
          data: {
            storyId: world.workspaceId,
            seq: 1,
            updateBase64: "",
            fenceToken: 1,
            agentWriteIds: [promotionWriteId(world.circleId, world.workspaceId)],
          },
        });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(collab.layer), instantRetries);

        const doc = yield* db.storyDoc.findUniqueOrThrow({
          where: { storyId: world.circleId },
          select: { absorbedIntoStoryId: true },
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(
          PromotionOutcome.Promoted({ storyId: world.workspaceId, sources: 3, steers: 2 }),
        );
        expect(doc.absorbedIntoStoryId).toBe(world.workspaceId);
        expect(story.mergedIntoStoryId).toBe(world.workspaceId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the private story retired when a compaction hides whether the absorb landed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;

        yield* seedStoryDoc({ storyId: world.circleId, absorbedIntoStoryId: world.workspaceId });
        yield* seedStoryDoc({ storyId: world.workspaceId, absorbedIntoStoryId: null });

        const collab = yield* unavailableWrites({
          failures: Number.POSITIVE_INFINITY,
          onFailure: db.storyDoc
            .update({
              where: { storyId: world.workspaceId },
              data: { snapshotSeq: { increment: 1 } },
            })
            .pipe(Effect.asVoid, Effect.orDie),
        });
        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(collab.layer), instantRetries);

        const doc = yield* db.storyDoc.findUniqueOrThrow({
          where: { storyId: world.circleId },
          select: { absorbedIntoStoryId: true },
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(outcome).toStrictEqual(PromotionOutcome.Skipped({ reason: "unavailable" }));
        expect(doc.absorbedIntoStoryId).toBe(world.workspaceId);
        expect(story.mergedIntoStoryId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never sends an absorb that would make private material wider",
    () =>
      Effect.gen(function* () {
        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        const intoCircle = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.workspaceId, audience: WORKSPACE },
          target: { storyId: world.circleId, audience: PRIVATE },
        }).pipe(Effect.provide(memory.layer));
        const sideways = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.circleId, audience: StoryAudience.Gated({ gate: PAIR }) },
        }).pipe(Effect.provide(memory.layer));
        const requests = yield* memory.requests;

        expect(intoCircle).toStrictEqual(PromotionOutcome.Skipped({ reason: "notNarrower" }));
        expect(sideways).toStrictEqual(PromotionOutcome.Skipped({ reason: "notNarrower" }));
        expect(requests).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips without sending when the private story is already merged",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* db.story.update({
          where: { id: world.circleId },
          data: { mergedIntoStoryId: world.workspaceId },
        });
        yield* memory.seed({ storyId: world.workspaceId, doc: seedDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: seedDoc("Digest rollout") });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(memory.layer));

        const requests = yield* memory.requests;
        const steers = yield* db.storySteer.count({ where: { storyId: world.workspaceId } });

        expect(outcome).toStrictEqual(PromotionOutcome.Skipped({ reason: "alreadyMerged" }));
        expect(requests).toStrictEqual([]);
        expect(steers).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "copies only the sources and steers the workspace story doesn't hold yet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedWorld;
        const memory = yield* makeStoryCollabClientMemory;
        const rename = yield* db.storySteer.findFirstOrThrow({
          where: { storyId: world.circleId, kind: "rename" },
        });

        yield* seedSource({ storyId: world.workspaceId, postId: world.s1, gate: CIRCLE });
        yield* db.storySteer.create({
          data: {
            id: mergedSteerId(rename.id, world.workspaceId),
            organizationId: REINTERSECT_ORG_ID,
            storyId: world.workspaceId,
            kind: "rename",
            memberId: rename.memberId,
            gateKey: CIRCLE,
            beforeText: rename.beforeText,
            afterText: rename.afterText,
            createdAt: rename.createdAt,
          },
        });
        yield* memory.seed({ storyId: world.workspaceId, doc: seedDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: seedDoc("Digest rollout") });

        const outcome = yield* promoteStory({
          organizationId: REINTERSECT_ORG_ID,
          story: { storyId: world.circleId, audience: PRIVATE },
          target: { storyId: world.workspaceId, audience: WORKSPACE },
        }).pipe(Effect.provide(memory.layer));

        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const steers = yield* db.storySteer.findMany({
          where: { storyId: world.workspaceId },
          orderBy: { createdAt: "asc" },
          select: { kind: true },
        });

        expect(outcome).toStrictEqual(
          PromotionOutcome.Promoted({ storyId: world.workspaceId, sources: 2, steers: 1 }),
        );
        expect(sources).toBe(5);
        expect(steers).toStrictEqual([{ kind: "rename" }, { kind: "edit" }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
