import type { CascadeAssignment } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pairStoryGate } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, HashMap, Layer, Option, Order } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { STORY_LIGHT_MODEL } from "#stories/model/routes";
import { linkToImport } from "#stories/provenanceTestFixtures";
import { makeCirclePublic } from "#stories/regate/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { conversationUnits } from "#stories/units/conversation";
import { callUnitKey, conversationUnitKey, StoryUnitEligibility } from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { runAssignCascade } from "./cascade.ts";
import {
  ASSIGN_AT,
  ASSIGN_LATER,
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  seedStory,
  seedUnits,
  sourceRow,
  tiltedVector,
} from "./testFixtures.ts";

const [PAIR_A, PAIR_B] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

const byUnitKey = Order.mapInput(Order.string, (row: CascadeAssignment) => row.unitKey);

const bySourceKey = Order.mapInput(
  Order.string,
  (row: { readonly sourceKey: string }) => row.sourceKey,
);

const pairSourceColumns = (gate: string) => ({
  kind: "dmWindow",
  gateKind: "pair",
  gateKey: gate,
  gatePairAId: PAIR_A,
  gatePairBId: PAIR_B,
  dmMemberAId: PAIR_A,
  dmMemberBId: PAIR_B,
});

interface DmVoteOptions {
  readonly memberTilts: ReadonlyArray<number>;
  readonly dmTilt: number;
}

const voteDmIntoPricing = Effect.fn("test.assign.voteDmIntoPricing")(function* ({
  memberTilts,
  dmTilt,
}: DmVoteOptions) {
  const db = yield* PrismaService;

  const members = yield* Effect.all(
    Array.map(memberTilts, () => seedConversation(ALL_HANDS_TEAM_ID)),
  );
  const unrelated = yield* seedConversation(ALL_HANDS_TEAM_ID);
  const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: textDocument("Let's hold the pilot's billing until it shows value."),
    },
  });
  const dmKey = `dm:${PAIR_A}:${PAIR_B}:${message.id}`;
  const key = conversationUnitKey;

  yield* seedStory("pricing");
  yield* seedUnits([
    ...Array.zipWith(members, memberTilts, (postId, tilt) => ({
      sourceKey: key(postId),
      sourceId: postId,
      embedding: tiltedVector(tilt),
    })),
    { sourceKey: key(unrelated), sourceId: unrelated, embedding: basisVector(9) },
    {
      sourceKey: dmKey,
      sourceId: message.id,
      kind: "dmWindow" as const,
      roomKey: gate,
      embedding: tiltedVector(dmTilt),
    },
  ]);
  yield* db.storySource.createMany({
    data: Array.map(members, (postId) =>
      sourceRow({ storyId: "pricing", sourceKey: key(postId), postId, state: "active" }),
    ),
  });

  const log = yield* makeStoryTaskLogMemory;
  const openRouter = scriptedOpenRouter(() =>
    openRouterAnswer({ story: "s1", confidence: 0.9, reason: "Same pricing work." }, 0.1),
  );

  const outcome = yield* runAssignCascade({
    organizationId: REINTERSECT_ORG_ID,
    roomKey: gate,
    unitKeys: [dmKey],
  }).pipe(
    Effect.provide(
      Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled, BackgroundJobsTestLayer),
    ),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );
  const joined = yield* db.storySource.findMany({
    where: { storyId: "pricing", sourceKey: dmKey },
    select: {
      kind: true,
      assignedRule: true,
      gateKind: true,
      gateKey: true,
      gatePairAId: true,
      gatePairBId: true,
      dmMemberAId: true,
      dmMemberBId: true,
    },
  });

  return { outcome, joined, requests: openRouter.requests, gate, dmKey };
});

describe("runAssignCascade", () => {
  it.effect(
    "absorbs, pools, judges a lone mention and a centroid match, keeps and retires one batch",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [anchor, sunk, linked, echo, stray, close, kept, retired] = yield* Effect.all(
          Array.makeBy(8, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const key = conversationUnitKey;

        yield* seedStory("launch");
        yield* seedStory("sink", { dismissedAt: ASSIGN_AT });
        yield* db.storyThemeProfile.createMany({
          data: [
            { storyId: "launch", centroid: basisVector(0), unitCount: 1 },
            { storyId: "sink", centroid: basisVector(5), unitCount: 1 },
          ],
        });
        yield* seedUnits([
          { sourceKey: key(anchor), sourceId: anchor, embedding: basisVector(0) },
          { sourceKey: key(sunk), sourceId: sunk, embedding: basisVector(5) },
          { sourceKey: key(linked), sourceId: linked, embedding: basisVector(7) },
          { sourceKey: key(echo), sourceId: echo, embedding: basisVector(5) },
          { sourceKey: key(stray), sourceId: stray, embedding: basisVector(9) },
          { sourceKey: key(close), sourceId: close, embedding: tiltedVector(0.6) },
          { sourceKey: key(kept), sourceId: kept, embedding: basisVector(3) },
          { sourceKey: key(retired), sourceId: retired, eligible: false },
        ]);
        yield* db.storySource.createMany({
          data: [
            sourceRow({
              storyId: "launch",
              sourceKey: key(anchor),
              postId: anchor,
              state: "active",
            }),
            sourceRow({ storyId: "launch", sourceKey: key(kept), postId: kept, state: "active" }),
            sourceRow({
              storyId: "launch",
              sourceKey: key(retired),
              postId: retired,
              state: "active",
              assignedBy: "machine",
            }),
            sourceRow({ storyId: "sink", sourceKey: key(sunk), postId: sunk, state: "active" }),
          ],
        });
        yield* db.postLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            fromPostId: linked,
            toPostId: anchor,
            kind: "mention",
          },
        });
        yield* db.conversationCard.update({
          where: { id: kept },
          data: { phase: "doing", phaseChangedAt: ASSIGN_LATER },
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() =>
          openRouterAnswer({ story: "s1", confidence: 0.9, reason: "Same launch work." }, 0.1),
        );

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: Array.map([linked, echo, stray, close, kept, retired], key),
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const sources = yield* db.storySource.findMany({
          where: { storyId: { in: ["launch", "sink"] } },
          select: { storyId: true, sourceKey: true, state: true, assignedRule: true },
        });
        const profiles = yield* db.storyThemeProfile.findMany({
          where: { storyId: { in: ["launch", "sink"] } },
          orderBy: { storyId: "asc" },
          select: { storyId: true, unitCount: true },
        });
        const rows = yield* log.rows;

        expect(Array.sort(outcome.assignments, byUnitKey)).toStrictEqual(
          Array.sort(
            [
              { unitKey: key(linked), storyId: "launch", rule: "judge", score: 0.9, sink: false },
              { unitKey: key(echo), storyId: "sink", rule: "similar", score: 1, sink: true },
              { unitKey: key(close), storyId: "launch", rule: "judge", score: 0.9, sink: false },
            ],
            byUnitKey,
          ),
        );
        expect(outcome.windowSignals).toStrictEqual([{ storyId: "launch", urgency: "urgent" }]);
        expect(outcome.rejudge).toStrictEqual([key(kept)]);
        expect(HashMap.get(outcome.poolGrowth, "workspace")).toStrictEqual(Option.some(1));
        expect(
          Array.map(
            Array.sort(
              Array.filter(sources, ({ storyId }) => storyId === "launch"),
              bySourceKey,
            ),
            ({ sourceKey, state, assignedRule }) => ({ sourceKey, state, assignedRule }),
          ),
        ).toStrictEqual(
          Array.sort(
            [
              { sourceKey: key(anchor), state: "active", assignedRule: "person" },
              { sourceKey: key(kept), state: "active", assignedRule: "person" },
              { sourceKey: key(retired), state: "gone", assignedRule: "cluster" },
              { sourceKey: key(linked), state: "active", assignedRule: "judge" },
              { sourceKey: key(close), state: "active", assignedRule: "judge" },
            ],
            bySourceKey,
          ),
        );
        expect(Array.filter(sources, ({ sourceKey }) => sourceKey === key(echo))).toStrictEqual([
          { storyId: "sink", sourceKey: key(echo), state: "active", assignedRule: "similar" },
        ]);
        expect(profiles).toStrictEqual([
          { storyId: "launch", unitCount: 3 },
          { storyId: "sink", unitCount: 2 },
        ]);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({ task: "assign", outcome: "accepted" });
        expect(openRouter.requests).toHaveLength(2);
        expect(openRouter.requests[0]?.model).toBe(STORY_LIGHT_MODEL);
        expect(JSON.stringify(openRouter.requests[0]?.messages)).toContain("Digest windows");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sends a one-person, two-message conversation's lone mention to the judge, which joins it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);

        const [anchor, update] = yield* Effect.all([
          seedConversation(ALL_HANDS_TEAM_ID),
          seedConversation(ALL_HANDS_TEAM_ID),
        ]);
        const key = conversationUnitKey;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: update,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("Shipped the digest window fix to staging."),
          },
        });
        yield* db.postLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            fromPostId: update,
            toPostId: anchor,
            kind: "mention",
          },
        });

        const units = yield* conversationUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [anchor, update],
        });

        yield* upsertStoryUnits(Array.map(units, ({ draft }) => draft));
        yield* seedStory("digest");
        yield* db.storySource.create({
          data: sourceRow({
            storyId: "digest",
            sourceKey: key(anchor),
            postId: anchor,
            state: "active",
          }),
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() =>
          openRouterAnswer({ story: "s1", confidence: 0.9, reason: "Same digest work." }, 0.1),
        );

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: [key(update)],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const joined = yield* db.storySource.findMany({
          where: { storyId: "digest", sourceKey: key(update) },
          select: { state: true, assignedRule: true },
        });

        expect(
          Array.sort(
            Array.map(units, ({ draft }) => ({
              sourceKey: draft.sourceKey,
              roomKey: draft.roomKey,
              eligibility: draft.eligibility,
            })),
            bySourceKey,
          ),
        ).toStrictEqual(
          Array.sort(
            Array.map([anchor, update], (postId) => ({
              sourceKey: key(postId),
              roomKey: "workspace",
              eligibility: StoryUnitEligibility.Eligible(),
            })),
            bySourceKey,
          ),
        );
        expect(outcome.assignments).toMatchObject([
          { unitKey: key(update), storyId: "digest", rule: "judge", sink: false },
        ]);
        expect(joined).toStrictEqual([{ state: "active", assignedRule: "judge" }]);
        expect(openRouter.requests).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "decides on a preloaded vote room instead of loading the room again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [anchor, other] = yield* Effect.all([
          seedConversation(ALL_HANDS_TEAM_ID),
          seedConversation(ALL_HANDS_TEAM_ID),
        ]);
        const key = conversationUnitKey;

        yield* seedStory("digest");
        yield* seedUnits([
          { sourceKey: key(anchor), sourceId: anchor, embedding: basisVector(0) },
          { sourceKey: key(other), sourceId: other, embedding: basisVector(9) },
        ]);
        yield* db.storySource.create({
          data: sourceRow({
            storyId: "digest",
            sourceKey: key(anchor),
            postId: anchor,
            state: "active",
          }),
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: [key(other)],
          voteRoom: {
            edgesByUnit: {
              [key(other)]: [{ unitKey: key(anchor), weight: 0.4, link: "structural" }],
            },
            vectors: [],
            crossRooms: HashMap.empty(),
          },
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );

        expect(outcome.assignments).toStrictEqual([
          { unitKey: key(other), storyId: "digest", rule: "explicit", score: 1, sink: false },
        ]);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "joins a DM to the workspace story its nearest workspace units sit in, under the pair's gate",
    () =>
      Effect.gen(function* () {
        const { outcome, joined, requests, gate, dmKey } = yield* voteDmIntoPricing({
          memberTilts: [1, 0.98, 0.96, 0.94],
          dmTilt: 0.97,
        });

        expect(outcome.assignments).toMatchObject([
          { unitKey: dmKey, storyId: "pricing", rule: "similar", sink: false },
        ]);
        expect(outcome.assignments[0]?.score).toBeCloseTo(0.797, 2);
        expect(joined).toStrictEqual([{ ...pairSourceColumns(gate), assignedRule: "similar" }]);
        expect(requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sends a DM whose cross-room vote is under 0.75 to the judge, which joins it under the pair's gate",
    () =>
      Effect.gen(function* () {
        const { outcome, joined, requests, gate, dmKey } = yield* voteDmIntoPricing({
          memberTilts: [1, 0.95, 0.9],
          dmTilt: 0.85,
        });

        expect(outcome.assignments).toStrictEqual([
          { unitKey: dmKey, storyId: "pricing", rule: "judge", score: 0.9, sink: false },
        ]);
        expect(joined).toStrictEqual([{ ...pairSourceColumns(gate), assignedRule: "judge" }]);
        expect(requests).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sends a DM whose workspace neighbours are split between stories to the judge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const posts = yield* Effect.all(Array.makeBy(6, () => seedConversation(ALL_HANDS_TEAM_ID)));
        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: textDocument("Let's hold the billing until the pilot shows value."),
          },
        });
        const dmKey = `dm:${PAIR_A}:${PAIR_B}:${message.id}`;
        const key = conversationUnitKey;

        yield* seedStory("launch");
        yield* seedStory("pricing");
        yield* seedUnits([
          ...Array.map(posts, (postId, index) => ({
            sourceKey: key(postId),
            sourceId: postId,
            embedding: Array.replace(Array.replace(basisVector(index + 1), index + 1, 0.6), 0, 0.8),
          })),
          {
            sourceKey: dmKey,
            sourceId: message.id,
            kind: "dmWindow" as const,
            roomKey: gate,
            embedding: basisVector(0),
          },
        ]);
        yield* db.storySource.createMany({
          data: Array.filterMap(posts, (postId, index) =>
            Option.map(Array.get(["pricing", "pricing", "launch", "launch"], index), (storyId) =>
              sourceRow({ storyId, sourceKey: key(postId), postId, state: "active" }),
            ),
          ),
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() =>
          openRouterAnswer({ story: null, confidence: 0.3, reason: "Different work." }, 0.1),
        );

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: gate,
          unitKeys: [dmKey],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const sent = JSON.stringify(openRouter.requests[0]?.messages);

        expect(outcome.assignments).toStrictEqual([]);
        expect(HashMap.get(outcome.poolGrowth, gate)).toStrictEqual(Option.some(1));
        expect(openRouter.requests).toHaveLength(1);
        expect(sent).toContain("launch");
        expect(sent).toContain("pricing");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "places a call on its call topic's story without the judge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const anchor = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const callId = createId();
        const callKey = callUnitKey(callId);

        yield* seedStory("digest");
        yield* seedUnits([
          {
            sourceKey: conversationUnitKey(anchor),
            sourceId: anchor,
            embedding: basisVector(0),
          },
          { sourceKey: callKey, sourceId: callId, kind: "call", embedding: basisVector(4) },
        ]);
        yield* db.storySource.create({
          data: sourceRow({
            storyId: "digest",
            sourceKey: conversationUnitKey(anchor),
            postId: anchor,
            state: "active",
          }),
        });
        yield* db.call.create({
          data: {
            id: callId,
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: anchor,
            createdById: BRUNO_MEMBER_ID,
            status: "ended",
            shareToken: `${callId}-share`,
            roomName: `call_${callId}`,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${callId}-topic`,
            kind: "callTopic",
            rootPostId: anchor,
            sortPath: `${callId}-topic`,
            callId,
            callTopicIndex: 0,
          },
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: [callKey],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );

        expect(outcome.assignments).toStrictEqual([
          { unitKey: callKey, storyId: "digest", rule: "explicit", score: 1, sink: false },
        ]);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "returns an empty outcome without loading stories when no unit is in the room",
    () =>
      Effect.gen(function* () {
        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: ["conv:missing"],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );

        expect(outcome.assignments).toStrictEqual([]);
        expect(outcome.windowSignals).toStrictEqual([]);
        expect(HashMap.size(outcome.poolGrowth)).toBe(0);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "keeps an imported conversation's old phase move out of the urgent window and a live one in it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [imported, live] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const key = conversationUnitKey;

        yield* linkToImport({ teamId: ALL_HANDS_TEAM_ID, postIds: [imported] });
        yield* seedStory("imported-launch");
        yield* seedStory("live-launch");
        yield* seedUnits([
          { sourceKey: key(imported), sourceId: imported, embedding: basisVector(0) },
          { sourceKey: key(live), sourceId: live, embedding: basisVector(1) },
        ]);
        yield* db.storySource.createMany({
          data: [
            sourceRow({
              storyId: "imported-launch",
              sourceKey: key(imported),
              postId: imported,
              state: "active",
            }),
            sourceRow({
              storyId: "live-launch",
              sourceKey: key(live),
              postId: live,
              state: "active",
            }),
          ],
        });
        yield* Effect.forEach([imported, live], (id) =>
          db.conversationCard.update({
            where: { id },
            data: { phase: "done", phaseChangedAt: ASSIGN_LATER },
          }),
        );

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() =>
          openRouterAnswer({ story: "s1", confidence: 0.9, reason: "Same launch work." }, 0.1),
        );

        const outcome = yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          unitKeys: [key(imported), key(live)],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );

        expect(outcome.windowSignals).toStrictEqual([
          { storyId: "imported-launch", urgency: "normal" },
          { storyId: "live-launch", urgency: "urgent" },
        ]);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
