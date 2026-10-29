import type { CandidateStory, StoryStanding } from "#stories/assign/types";
import type { DetectionCluster } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashSet, Option } from "effect";
import {
  cosineSimilarity,
  matchCluster,
  meanVector,
  promotionTarget,
  STORY_MATCH_JOIN_OVERLAP,
  STORY_PROMOTE_CENTROID_COSINE,
  STORY_PROMOTE_MARGIN,
} from "./match.ts";
import { ClusterMatch } from "./types.ts";

interface StoryFixture {
  readonly storyId: string;
  readonly state?: StoryStanding;
  readonly active?: ReadonlyArray<string>;
  readonly removed?: ReadonlyArray<string>;
  readonly centroid?: ReadonlyArray<number>;
  readonly audience?: StoryAudience;
}

const story = ({
  storyId,
  state = "live",
  active = [],
  removed = [],
  centroid,
  audience = StoryAudience.Workspace(),
}: StoryFixture): CandidateStory => ({
  storyId,
  state,
  audience,
  activeUnitKeys: HashSet.fromIterable(active),
  removedUnitKeys: HashSet.fromIterable(removed),
  centroid: Option.fromNullable(centroid),
});

const cluster = (
  unitKeys: Array.NonEmptyReadonlyArray<string>,
  centroid?: ReadonlyArray<number>,
): DetectionCluster => ({ unitKeys, centroid: Option.fromNullable(centroid) });

const atCosine = (cosine: number) => [cosine, Math.sqrt(1 - cosine * cosine)];

const AXIS = [1, 0];

const TEN = Array.makeBy(10, (index) => `conv:${index + 1}`);

describe("matchCluster", () => {
  it("joins the one live story that holds 60% of the cluster", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [story({ storyId: "live", active: Array.take(TEN, 6) })],
    });

    expect(match).toStrictEqual(ClusterMatch.Join({ storyId: "live", score: 0.6 }));
  });

  it("sends a cluster just under the join overlap to the judge", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [story({ storyId: "live", active: Array.take(TEN, 5) })],
    });

    expect(STORY_MATCH_JOIN_OVERLAP).toBe(0.6);
    expect(match).toStrictEqual(ClusterMatch.Judge());
  });

  it("judges a cluster that two live stories both hold", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [
        story({ storyId: "first", active: Array.take(TEN, 6) }),
        story({ storyId: "second", active: Array.drop(TEN, 4) }),
      ],
    });

    expect(match).toStrictEqual(ClusterMatch.Judge());
  });

  it("absorbs into a dismissed story at exactly 30% overlap", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [story({ storyId: "dismissed", state: "dismissed", active: Array.take(TEN, 3) })],
    });

    expect(match).toStrictEqual(ClusterMatch.Absorb({ storyId: "dismissed", score: 0.3 }));
  });

  it("leaves a dismissed story under 30% overlap and the centroid bar to the judge", () => {
    const match = matchCluster({
      cluster: cluster(TEN, AXIS),
      stories: [
        story({
          storyId: "dismissed",
          state: "dismissed",
          active: Array.take(TEN, 2),
          centroid: atCosine(0.81),
        }),
      ],
    });

    expect(match).toStrictEqual(ClusterMatch.Judge());
  });

  it("absorbs into a dismissed story at exactly 0.82 centroid cosine with no shared units", () => {
    const match = matchCluster({
      cluster: cluster(TEN, AXIS),
      stories: [story({ storyId: "dismissed", state: "dismissed", centroid: atCosine(0.82) })],
    });

    expect(ClusterMatch.$is("Absorb")(match) && match.storyId).toBe("dismissed");
  });

  it("never joins a dismissed story, even when it holds the whole cluster", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [story({ storyId: "dismissed", state: "dismissed", active: TEN })],
    });

    expect(match).toStrictEqual(ClusterMatch.Absorb({ storyId: "dismissed", score: 1 }));
  });

  it("prefers the live join over a dismissed sink", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [
        story({ storyId: "live", active: Array.take(TEN, 7) }),
        story({ storyId: "dismissed", state: "dismissed", active: Array.drop(TEN, 5) }),
      ],
    });

    expect(match).toStrictEqual(ClusterMatch.Join({ storyId: "live", score: 0.7 }));
  });

  it("absorbs into the strongest dismissed story when two qualify", () => {
    const match = matchCluster({
      cluster: cluster(TEN),
      stories: [
        story({ storyId: "weak", state: "dismissed", active: Array.take(TEN, 3) }),
        story({ storyId: "strong", state: "dismissed", active: Array.drop(TEN, 5) }),
      ],
    });

    expect(match).toStrictEqual(ClusterMatch.Absorb({ storyId: "strong", score: 0.5 }));
  });

  it("ignores merged and archived stories", () => {
    const match = matchCluster({
      cluster: cluster(TEN, AXIS),
      stories: [
        story({ storyId: "merged", state: "merged", active: TEN, centroid: AXIS }),
        story({ storyId: "archived", state: "archived", active: TEN, centroid: AXIS }),
      ],
    });

    expect(match).toStrictEqual(ClusterMatch.Judge());
  });

  it("judges when there are no candidate stories", () => {
    expect(matchCluster({ cluster: cluster(TEN), stories: [] })).toStrictEqual(
      ClusterMatch.Judge(),
    );
  });
});

describe("promotionTarget", () => {
  const PRIVATE = story({
    storyId: "private",
    audience: StoryAudience.Gated({ gate: circleStoryGate("team1") }),
    centroid: AXIS,
  });

  const targetOf = (cosines: ReadonlyArray<number>) =>
    Option.map(
      promotionTarget({
        story: PRIVATE,
        workspaceStories: Array.map(cosines, (cosine, index) =>
          story({ storyId: `workspace-${index + 1}`, centroid: atCosine(cosine) }),
        ),
      }),
      ({ storyId }) => storyId,
    );

  it("targets a live workspace story at exactly 0.88 centroid cosine", () => {
    expect(STORY_PROMOTE_CENTROID_COSINE).toBe(0.88);
    expect(targetOf([0.88])).toStrictEqual(Option.some("workspace-1"));
  });

  it("has no target just under 0.88", () => {
    expect(targetOf([0.87])).toStrictEqual(Option.none());
  });

  it("targets the closest story only when it leads the next one by the margin", () => {
    expect(STORY_PROMOTE_MARGIN).toBe(0.05);
    expect(targetOf([0.95, 0.9])).toStrictEqual(Option.some("workspace-1"));
    expect(targetOf([0.95, 0.91])).toStrictEqual(Option.none());
  });

  it("counts a runner-up under the cosine bar against the margin", () => {
    expect(targetOf([0.9, 0.86])).toStrictEqual(Option.none());
    expect(targetOf([0.9, 0.84])).toStrictEqual(Option.some("workspace-1"));
  });

  it("merges the snapshot's duplicate positioning stories and none of its unrelated pairs", () => {
    expect(targetOf([0.896, 0.835, 0.814])).toStrictEqual(Option.some("workspace-1"));
    expect(targetOf([0.807, 0.777, 0.75])).toStrictEqual(Option.none());
    expect(targetOf([0.801, 0.69, 0.688])).toStrictEqual(Option.none());
    expect(targetOf([0.862])).toStrictEqual(Option.none());
  });

  it("picks the closest workspace story", () => {
    const target = promotionTarget({
      story: PRIVATE,
      workspaceStories: [
        story({ storyId: "near", centroid: atCosine(0.85) }),
        story({ storyId: "nearest", centroid: atCosine(0.95) }),
      ],
    });

    expect(Option.map(target, ({ storyId }) => storyId)).toStrictEqual(Option.some("nearest"));
  });

  it("never targets a gated, dismissed or centroid-less story", () => {
    const target = promotionTarget({
      story: PRIVATE,
      workspaceStories: [
        story({
          storyId: "circle",
          centroid: AXIS,
          audience: StoryAudience.Gated({ gate: circleStoryGate("team2") }),
        }),
        story({ storyId: "dismissed", state: "dismissed", centroid: AXIS }),
        story({ storyId: "blank" }),
      ],
    });

    expect(target).toStrictEqual(Option.none());
  });

  it("has no target when the private story has no centroid", () => {
    const target = promotionTarget({
      story: story({ storyId: "private", audience: PRIVATE.audience }),
      workspaceStories: [story({ storyId: "workspace", centroid: AXIS })],
    });

    expect(target).toStrictEqual(Option.none());
  });
});

describe("cosineSimilarity and meanVector", () => {
  it("returns none for mismatched or zero vectors", () => {
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toStrictEqual(Option.none());
    expect(cosineSimilarity([0, 0], [1, 0])).toStrictEqual(Option.none());
  });

  it("averages vectors of the first vector's length", () => {
    expect(
      meanVector([
        [1, 0],
        [0, 1],
        [1, 2, 3],
      ]),
    ).toStrictEqual(Option.some([0.5, 0.5]));
    expect(meanVector([])).toStrictEqual(Option.none());
  });
});
