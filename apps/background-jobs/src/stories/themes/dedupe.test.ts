import type { CandidateStory, CascadeUnit } from "#stories/assign/types";
import type { DetectionRoom, StoryCreationCandidate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option } from "effect";
import { DuplicateGroup } from "#stories/themes/dedupeSchemas";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import {
  applyDuplicateGroups,
  creationOverlap,
  liveRoomStories,
  mergeOverlappingCreations,
  needsDuplicateCheck,
  STORY_DEDUPE_CONFIDENCE,
} from "./dedupe.ts";

const AT = new Date("2026-10-01T09:00:00.000Z");

const REASON = "The same theme from two angles.";

const unit = (unitKey: string): CascadeUnit => ({
  unitKey,
  kind: "conversation",
  sourceId: unitKey,
  gate: Option.none(),
  eligible: true,
  embedding: Option.none(),
  startedAt: AT,
  lastActivityAt: AT,
  memberships: [],
  triggers: [],
});

interface CreationOptions {
  readonly title: string;
  readonly emoji: string;
  readonly unitKeys: Array.NonEmptyReadonlyArray<string>;
  readonly confidence?: number;
}

const creation = ({
  title,
  emoji,
  unitKeys,
  confidence = 0.8,
}: CreationOptions): StoryCreationCandidate => ({
  title,
  emoji,
  confidence,
  units: Array.map(unitKeys, unit),
});

const story = (storyId: string, removed: ReadonlyArray<string> = []): CandidateStory => ({
  storyId,
  state: "live",
  audience: StoryAudience.Workspace(),
  activeUnitKeys: HashSet.fromIterable(["conv:held"]),
  removedUnitKeys: HashSet.fromIterable(removed),
  centroid: Option.none(),
});

const WORK = creation({
  title: "Work communication positioning",
  emoji: "📣",
  unitKeys: ["conv:w1", "conv:w2", "conv:w3", "conv:w4"],
  confidence: 0.9,
});

const GROWTH = creation({
  title: "Growth messaging and positioning",
  emoji: "🎯",
  unitKeys: ["conv:g1", "conv:g2"],
  confidence: 0.95,
});

const PRICING = creation({
  title: "Pricing pilot",
  emoji: "💸",
  unitKeys: ["conv:p1", "conv:p2", "conv:p3"],
});

const POSITIONING_STORY = "story-positioning";

describe("mergeOverlappingCreations", () => {
  it("merges creations sharing half the smaller one's units, leaving nothing to ask", () => {
    const twin = creation({
      title: "Positioning",
      emoji: "🧭",
      unitKeys: ["conv:w3", "conv:w4", "conv:x1"],
    });

    const merged = mergeOverlappingCreations([WORK, twin]);

    expect(creationOverlap(WORK, twin)).toBeCloseTo(2 / 3);
    expect(merged).toStrictEqual([{ ...WORK, units: [...WORK.units, unit("conv:x1")] }]);
    expect(needsDuplicateCheck({ creations: merged, stories: [] })).toBe(false);
  });

  it("keeps creations apart below half overlap", () => {
    const left = creation({
      title: "Search ranking",
      emoji: "🔎",
      unitKeys: ["conv:a1", "conv:a2", "conv:a3"],
    });
    const right = creation({
      title: "Search latency",
      emoji: "⏱️",
      unitKeys: ["conv:a3", "conv:b1", "conv:b2"],
    });

    expect(mergeOverlappingCreations([left, right, PRICING])).toStrictEqual([left, right, PRICING]);
  });
});

describe("needsDuplicateCheck", () => {
  it("asks only when a run has two new stories, or one beside a live story", () => {
    expect(needsDuplicateCheck({ creations: [], stories: [story(POSITIONING_STORY)] })).toBe(false);
    expect(needsDuplicateCheck({ creations: [PRICING], stories: [] })).toBe(false);
    expect(needsDuplicateCheck({ creations: [PRICING], stories: [story(POSITIONING_STORY)] })).toBe(
      true,
    );
    expect(needsDuplicateCheck({ creations: [WORK, GROWTH], stories: [] })).toBe(true);
  });
});

describe("liveRoomStories", () => {
  it("offers only the live stories the room's judge can see", () => {
    const room: DetectionRoom = {
      roomKey: STORY_UNIT_WORKSPACE_ROOM,
      gate: Option.none(),
      candidates: [
        story("story-live"),
        { ...story("story-dismissed"), state: "dismissed" },
        { ...story("story-merged"), state: "merged" },
        {
          ...story("story-circle"),
          audience: StoryAudience.Gated({ gate: circleStoryGate("team-1") }),
        },
      ],
      units: HashMap.empty(),
      meta: HashMap.empty(),
      graph: { nodes: [], edges: [] },
    };

    expect(Array.map(liveRoomStories(room), ({ storyId }) => storyId)).toStrictEqual([
      "story-live",
    ]);
  });
});

describe("applyDuplicateGroups", () => {
  const merging = (confidence: number) =>
    applyDuplicateGroups({
      creations: [WORK, GROWTH, PRICING],
      stories: [],
      groups: [DuplicateGroup.Merged({ keep: 1, members: [0, 1], confidence, reason: REASON })],
    });

  it("merges a sure group into one story under the title and emoji the judge kept", () => {
    expect(merging(0.9)).toStrictEqual({
      creations: [
        {
          title: GROWTH.title,
          emoji: GROWTH.emoji,
          confidence: WORK.confidence,
          units: [...WORK.units, ...GROWTH.units],
        },
        PRICING,
      ],
      joins: [],
    });
    expect(merging(STORY_DEDUPE_CONFIDENCE).creations).toHaveLength(2);
  });

  it("leaves a group below the bar apart", () => {
    expect(merging(STORY_DEDUPE_CONFIDENCE - 0.01)).toStrictEqual({
      creations: [WORK, GROWTH, PRICING],
      joins: [],
    });
  });

  it("turns new stories grouped with a live story into one join of that story", () => {
    const result = applyDuplicateGroups({
      creations: [WORK, GROWTH, PRICING],
      stories: [story(POSITIONING_STORY)],
      groups: [
        DuplicateGroup.JoinsStory({
          storyId: POSITIONING_STORY,
          members: [0, 1],
          confidence: 0.8,
          reason: REASON,
        }),
      ],
    });

    expect(result).toStrictEqual({
      creations: [PRICING],
      joins: [
        {
          storyId: POSITIONING_STORY,
          units: [...WORK.units, ...GROWTH.units],
          score: 0.8,
        },
      ],
    });
  });

  it("keeps a new story as proposed when a person removed one of its units from that story", () => {
    const result = applyDuplicateGroups({
      creations: [WORK, GROWTH, PRICING],
      stories: [story(POSITIONING_STORY, ["conv:g2"])],
      groups: [
        DuplicateGroup.JoinsStory({
          storyId: POSITIONING_STORY,
          members: [0, 1],
          confidence: 0.8,
          reason: REASON,
        }),
      ],
    });

    expect(result).toStrictEqual({
      creations: [GROWTH, PRICING],
      joins: [{ storyId: POSITIONING_STORY, units: WORK.units, score: 0.8 }],
    });
  });

  it("creates every new story when no group clears the bar or names a known story", () => {
    const result = applyDuplicateGroups({
      creations: [WORK, PRICING],
      stories: [],
      groups: [
        DuplicateGroup.JoinsStory({
          storyId: "story-gone",
          members: [0],
          confidence: 0.9,
          reason: REASON,
        }),
      ],
    });

    expect(result).toStrictEqual({ creations: [WORK, PRICING], joins: [] });
  });
});
