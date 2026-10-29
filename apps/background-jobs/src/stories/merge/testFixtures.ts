import type { StoryGate } from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, pairStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { PRIVATE_CIRCLE_ID, seedAccessWorld } from "#stories/access/testFixtures";
import { conversationUnitKey } from "#stories/units/types";

const MERGE_AT = new Date("2026-10-06T09:00:00.000Z");

export const MERGE_CIRCLE = circleStoryGate(PRIVATE_CIRCLE_ID);

export const MERGE_PAIR = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

interface MergeSourceFixture {
  readonly storyId: string;
  readonly postId: string;
  readonly gate: StoryGate | null;
}

const seedSource = ({ storyId, postId, gate }: MergeSourceFixture) =>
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
        state: "active",
        occurredAt: MERGE_AT,
        lastActivityAt: MERGE_AT,
      },
    }),
  );

export const mergeDoc = (title: string) =>
  storyDocJson(title, paragraph("p1", text(`${title} so far`)));

export const seedMergeWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;

  const [w1, w2] = yield* Effect.all(Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)));
  const s1 = yield* seedConversation(PRIVATE_CIRCLE_ID);

  const workspace = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Digest windows",
      createdByKind: "agent",
      themeProfile: { create: { centroid: [1, 0], unitCount: 2 } },
    },
  });
  const otherWorkspace = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Digest emails",
      createdByKind: "person",
      createdByMemberId: BRUNO_MEMBER_ID,
      themeProfile: { create: { centroid: [0, 1], unitCount: 2 } },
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
      { storyId: otherWorkspace.id, postId: w1, gate: null },
      { storyId: otherWorkspace.id, postId: w2, gate: null },
      { storyId: circle.id, postId: s1, gate: MERGE_CIRCLE },
      { storyId: circle.id, postId: w2, gate: null },
    ],
    seedSource,
  );
  yield* db.storySteer.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        storyId: otherWorkspace.id,
        kind: "rename",
        memberId: BRUNO_MEMBER_ID,
        gateKey: STORY_UNGATED_KEY,
        beforeText: "Email digests",
        afterText: "Digest emails",
        createdAt: new Date("2026-10-07T09:00:00.000Z"),
      },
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
        gateKey: MERGE_PAIR,
        blockId: "p1",
        anchor: { quote: "only us" },
        afterText: "only us",
        createdAt: new Date("2026-10-08T09:00:00.000Z"),
      },
    ],
  });

  return {
    workspaceId: workspace.id,
    otherWorkspaceId: otherWorkspace.id,
    circleId: circle.id,
    w1,
    w2,
    s1,
  };
});

export const pointMergeAt = (storyId: string, intoStoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.update({ where: { id: storyId }, data: { mergedIntoStoryId: intoStoryId } }),
  );
