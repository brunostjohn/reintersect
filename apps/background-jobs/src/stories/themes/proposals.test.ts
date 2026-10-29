import type { CascadeUnit, SourceLabel } from "#stories/assign/types";
import type { DetectionRoom, StoryCreationCandidate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Order } from "effect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import {
  joinedProposal,
  proposalCandidate,
  proposalJudgeStory,
  storyProposals,
} from "./proposals.ts";

const ROOM: DetectionRoom = {
  roomKey: STORY_UNIT_WORKSPACE_ROOM,
  gate: Option.none(),
  candidates: [],
  units: HashMap.empty(),
  meta: HashMap.empty(),
  graph: { nodes: [], edges: [] },
};

interface UnitOptions {
  readonly unitKey: string;
  readonly day: number;
  readonly embedding?: ReadonlyArray<number>;
}

const unit = ({ unitKey, day, embedding }: UnitOptions): CascadeUnit => ({
  unitKey,
  kind: "conversation",
  sourceId: unitKey,
  gate: Option.none(),
  eligible: true,
  embedding: Option.fromNullable(embedding),
  startedAt: new Date("2026-10-01T09:00:00.000Z"),
  lastActivityAt: new Date(`2026-10-${String(day).padStart(2, "0")}T09:00:00.000Z`),
  memberships: [],
  triggers: [],
});

const label = (title: string): SourceLabel => ({
  title,
  line: Option.none(),
  place: Option.none(),
});

const FERNHILL: StoryCreationCandidate = {
  title: "Fernhill pilot",
  emoji: "🤝",
  confidence: 0.9,
  units: [
    unit({ unitKey: "conv:a", day: 2, embedding: [1, 0] }),
    unit({ unitKey: "conv:b", day: 9, embedding: [0, 1] }),
  ],
};

const PROPOSAL = { storyId: "proposal:1", creation: FERNHILL };

describe("storyProposals", () => {
  it("proposes one story per theme the earlier batches would create", () => {
    const proposals = storyProposals([
      FERNHILL,
      { ...FERNHILL, title: "fernhill pilot", units: [unit({ unitKey: "conv:c", day: 3 })] },
      { ...FERNHILL, title: "Office move", units: [unit({ unitKey: "conv:d", day: 4 })] },
    ]);

    expect(Array.map(proposals, ({ storyId }) => storyId)).toStrictEqual([
      "proposal:1",
      "proposal:2",
    ]);
    expect(
      Array.map(proposals, ({ creation }) => [creation.title, creation.units.length]),
    ).toStrictEqual([
      ["Fernhill pilot", 3],
      ["Office move", 1],
    ]);
  });
});

describe("proposalCandidate", () => {
  it("ranks a proposal as a live story of the room centred on its units", () => {
    const candidate = proposalCandidate(ROOM, PROPOSAL);

    expect(candidate.storyId).toBe("proposal:1");
    expect(candidate.state).toBe("live");
    expect(candidate.audience).toStrictEqual(StoryAudience.Workspace());
    expect(Array.sort(HashSet.toValues(candidate.activeUnitKeys), Order.string)).toStrictEqual([
      "conv:a",
      "conv:b",
    ]);
    expect(HashSet.size(candidate.removedUnitKeys)).toBe(0);
    expect(candidate.centroid).toStrictEqual(Option.some([0.5, 0.5]));
  });
});

describe("proposalJudgeStory", () => {
  it("lists a proposal like a story with its latest unit titles first", () => {
    const story = proposalJudgeStory({
      proposal: PROPOSAL,
      labels: HashMap.make(["conv:a", label("Pilot kickoff")], ["conv:b", label("Pilot pricing")]),
    });

    expect(story).toStrictEqual({
      id: "proposal:1",
      title: "Fernhill pilot",
      emoji: Option.some("🤝"),
      now: Option.none(),
      phase: "discussing",
      recentSourceTitles: ["Pilot pricing", "Pilot kickoff"],
      steers: [],
      dismissed: false,
    });
  });
});

describe("joinedProposal", () => {
  const joining = [unit({ unitKey: "conv:e", day: 12 }), unit({ unitKey: "conv:f", day: 13 })];

  it("leaves a join onto a real story to the placement path", () => {
    expect(
      joinedProposal({
        proposals: [PROPOSAL],
        storyId: "story-real",
        units: joining,
        confidence: 0.7,
      }),
    ).toStrictEqual(Option.none());
  });

  it("turns a join onto a proposal into a creation under the proposal's title", () => {
    expect(
      joinedProposal({
        proposals: [PROPOSAL],
        storyId: "proposal:1",
        units: joining,
        confidence: 0.7,
      }),
    ).toStrictEqual(
      Option.some([{ title: "Fernhill pilot", emoji: "🤝", confidence: 0.7, units: joining }]),
    );
  });

  it("creates nothing when no units of the joining cluster are left", () => {
    expect(
      joinedProposal({ proposals: [PROPOSAL], storyId: "proposal:1", units: [], confidence: 0.7 }),
    ).toStrictEqual(Option.some([]));
  });
});
