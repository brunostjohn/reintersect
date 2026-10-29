import type { CandidateStory, CascadeEdge, RoomVectors } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { pairStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option } from "effect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { centroidMediansOf, nearestInRoom, neighborhoodOf } from "./vote.ts";

const story = (
  storyId: string,
  centroid: Option.Option<ReadonlyArray<number>>,
  audience: StoryAudience = StoryAudience.Workspace(),
) =>
  ({
    storyId,
    state: "live",
    audience,
    activeUnitKeys: HashSet.empty(),
    removedUnitKeys: HashSet.empty(),
    centroid,
  }) satisfies CandidateStory;

const planar = (cosine: number) => [cosine, Math.sqrt(1 - cosine * cosine)];

const NO_CROSS_ROOMS = HashMap.empty<string, RoomVectors>();

describe("centroidMediansOf", () => {
  it("takes the middle cosine of an odd room and the mean of the middle two of an even one", () => {
    const odd = [
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    const candidates = [story("launch", Option.some([1, 0]))];
    const medianOf = (ownVectors: ReadonlyArray<ReadonlyArray<number>>) =>
      Option.getOrElse(
        HashMap.get(
          centroidMediansOf({ ownVectors, crossRooms: NO_CROSS_ROOMS, candidates }),
          "launch",
        ),
        () => 0,
      );

    expect(medianOf(odd)).toBeCloseTo(Math.SQRT1_2);
    expect(medianOf([...odd, [-1, 0]])).toBeCloseTo(Math.SQRT1_2 / 2);
  });

  it("leaves out a story without a centroid and every story of a room without embeddings", () => {
    const candidates = [story("bare", Option.none()), story("launch", Option.some([1, 0]))];
    const medians = centroidMediansOf({
      ownVectors: [[1, 0]],
      crossRooms: NO_CROSS_ROOMS,
      candidates,
    });

    expect(HashMap.has(medians, "launch")).toBe(true);
    expect(HashMap.has(medians, "bare")).toBe(false);
    expect(
      HashMap.size(centroidMediansOf({ ownVectors: [], crossRooms: NO_CROSS_ROOMS, candidates })),
    ).toBe(0);
  });

  it("measures a story from another room against that room's units", () => {
    const medians = centroidMediansOf({
      ownVectors: [[0, 1]],
      crossRooms: HashMap.make([
        STORY_UNIT_WORKSPACE_ROOM,
        {
          units: [
            { unitKey: "conv:a", vector: [1, 0] },
            { unitKey: "conv:b", vector: [1, 1] },
          ],
          baseline: Option.none(),
        },
      ]),
      candidates: [
        story("launch", Option.some([1, 0])),
        story(
          "pair",
          Option.some([1, 0]),
          StoryAudience.Gated({ gate: pairStoryGate("member-a", "member-b") }),
        ),
      ],
    });

    expect(Option.getOrElse(HashMap.get(medians, "launch"), () => 0)).toBeCloseTo(
      (1 + Math.SQRT1_2) / 2,
    );
    expect(Option.getOrElse(HashMap.get(medians, "pair"), () => 1)).toBeCloseTo(0);
  });
});

describe("nearestInRoom", () => {
  it("keeps the 10 closest units above the kNN floor at the unfloored semantic weight", () => {
    const room = {
      units: [
        ...Array.makeBy(12, (index) => ({
          unitKey: `conv:${String(index).padStart(2, "0")}`,
          vector: planar(0.98 - 0.03 * index),
        })),
        { unitKey: "conv:far", vector: planar(0.3) },
      ],
      baseline: Option.none(),
    } satisfies RoomVectors;

    const nearest = nearestInRoom([1, 0], room);

    expect(Array.map(nearest, ({ unitKey }) => unitKey)).toStrictEqual(
      Array.makeBy(10, (index) => `conv:${String(index).padStart(2, "0")}`),
    );
    expect(nearest[0]?.weight).toBeCloseTo(0.96);
    expect(nearest[9]?.weight).toBeCloseTo(0.42);
  });

  it("weights a neighbour against the room's cosine baseline", () => {
    const nearest = nearestInRoom([1, 0], {
      units: [{ unitKey: "conv:a", vector: planar(0.6) }],
      baseline: Option.some({ mean: 0.3, sd: 0.1 }),
    });

    expect(Array.map(nearest, ({ unitKey }) => unitKey)).toStrictEqual(["conv:a"]);
    expect(nearest[0]?.weight).toBeCloseTo((3 - 1.3) / 2.5);
  });
});

describe("neighborhoodOf", () => {
  it("keeps the 10 heaviest neighbours, counts a link at full weight and adds the prior", () => {
    const edges: ReadonlyArray<CascadeEdge> = [
      ...Array.makeBy(12, (index) => ({
        unitKey: `pool:${index}`,
        weight: (index + 1) / 20,
        link: "none" as const,
      })),
      { unitKey: "linked", weight: 0.4, link: "strong" },
    ];

    const { closest, total } = neighborhoodOf(edges);

    expect(Array.map(closest, ({ unitKey }) => unitKey)).toStrictEqual([
      "linked",
      ...Array.makeBy(9, (index) => `pool:${11 - index}`),
    ]);
    expect(total).toBeCloseTo(1 + 3.6 + 1);
  });
});
