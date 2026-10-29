import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, pairStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { narrowAnchoredRows } from "#collab/auth/narrowAnchors";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const FRENS = circleStoryGate(FRENS_TEAM_ID);

const ALL_HANDS = circleStoryGate(ALL_HANDS_TEAM_ID);

const BRUNO_AND_FABIA = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const passage = (blockId: string, exact: string) => ({
  blockId,
  exact,
  prefix: "",
  suffix: "",
  start: 0,
});

interface SeedReactionOptions {
  readonly storyId: string;
  readonly memberId: string;
  readonly emoji: string;
  readonly blockId: string;
  readonly gate: StoryGate | null;
}

interface SeedRunOptions {
  readonly storyId: string;
  readonly memberId: string;
  readonly blockId: string;
  readonly gate: StoryGate | null;
}

const seedStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdByKind: "agent",
      audienceKind: "circle",
      audienceTeamId: ALL_HANDS_TEAM_ID,
    },
    select: { id: true },
  });

  return story.id;
});

const seedReaction = Effect.fn("test.seedReaction")(function* ({
  storyId,
  memberId,
  emoji,
  blockId,
  gate,
}: SeedReactionOptions) {
  const db = yield* PrismaService;

  const anchor = passage(blockId, emoji);
  const reaction = yield* db.storyReaction.create({
    data: {
      storyId,
      memberId,
      emoji,
      anchor,
      anchorKey: `${blockId}:0:${emoji}`,
      ...gateColumns(gate),
    },
    select: { id: true },
  });

  return reaction.id;
});

const seedRun = Effect.fn("test.seedRun")(function* ({
  storyId,
  memberId,
  blockId,
  gate,
}: SeedRunOptions) {
  const db = yield* PrismaService;

  const run = yield* db.storyAgentRun.create({
    data: {
      storyId,
      memberId,
      kind: "steer",
      instruction: "Tighten this",
      anchor: passage(blockId, "Budget"),
      ...gateColumns(gate),
    },
    select: { id: true },
  });

  return run.id;
});

describe("narrowAnchoredRows", () => {
  it.effect("re-gates passage reactions whose new readers could read them, deletes the rest", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const storyId = yield* seedStory;
      const ungated = yield* seedReaction({
        storyId,
        memberId: FABIA_MEMBER_ID,
        emoji: "👍",
        blockId: "b1",
        gate: null,
      });
      const wider = yield* seedReaction({
        storyId,
        memberId: AUSTIN_MEMBER_ID,
        emoji: "🎉",
        blockId: "b1",
        gate: ALL_HANDS,
      });
      const foreign = yield* seedReaction({
        storyId,
        memberId: BRUNO_MEMBER_ID,
        emoji: "👀",
        blockId: "b1",
        gate: BRUNO_AND_FABIA,
      });
      const untouched = yield* seedReaction({
        storyId,
        memberId: FABIA_MEMBER_ID,
        emoji: "🙌",
        blockId: "b9",
        gate: null,
      });
      const wholeStory = yield* db.storyReaction.create({
        data: { storyId, memberId: FABIA_MEMBER_ID, emoji: "❤️", ...gateColumns(null) },
        select: { id: true },
      });

      yield* narrowAnchoredRows({
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        blockIds: ["b1"],
        gate: FRENS,
      });

      const rows = yield* db.storyReaction.findMany({
        where: { storyId },
        select: { id: true, gateKey: true, gateKind: true, gateTeamId: true },
      });
      const gateOf = (id: string) => rows.find((row) => row.id === id);

      expect(gateOf(ungated)).toStrictEqual({
        id: ungated,
        gateKey: FRENS,
        gateKind: "circle",
        gateTeamId: FRENS_TEAM_ID,
      });
      expect(gateOf(wider)?.gateKey).toBe(FRENS);
      expect(gateOf(foreign)).toBeUndefined();
      expect(gateOf(untouched)?.gateKey).toBe("story");
      expect(gateOf(wholeStory.id)?.gateKey).toBe("story");
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("re-gates steer runs it may, and strips the passage from the others", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const storyId = yield* seedStory;
      const covered = yield* seedRun({
        storyId,
        memberId: AUSTIN_MEMBER_ID,
        blockId: "b1",
        gate: null,
      });
      const foreign = yield* seedRun({
        storyId,
        memberId: BRUNO_MEMBER_ID,
        blockId: "b1",
        gate: BRUNO_AND_FABIA,
      });

      yield* narrowAnchoredRows({
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        blockIds: ["b1"],
        gate: FRENS,
      });

      const runs = yield* db.storyAgentRun.findMany({
        where: { storyId },
        select: { id: true, gateKey: true, anchor: true },
      });

      expect(runs.find((run) => run.id === covered)).toStrictEqual({
        id: covered,
        gateKey: FRENS,
        anchor: passage("b1", "Budget"),
      });
      expect(runs.find((run) => run.id === foreign)).toStrictEqual({
        id: foreign,
        gateKey: BRUNO_AND_FABIA,
        anchor: null,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("leaves rows already under the new gate alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const storyId = yield* seedStory;
      const same = yield* seedReaction({
        storyId,
        memberId: BRUNO_MEMBER_ID,
        emoji: "✅",
        blockId: "b1",
        gate: FRENS,
      });

      yield* narrowAnchoredRows({
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        blockIds: ["b1"],
        gate: FRENS,
      });

      const row = yield* db.storyReaction.findUniqueOrThrow({
        where: { id: same },
        select: { gateKey: true },
      });

      expect(row.gateKey).toBe(FRENS);
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
