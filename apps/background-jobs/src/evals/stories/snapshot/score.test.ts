import type { SnapshotGold, SnapshotGoldUnit } from "#evals/stories/snapshot/gold";
import type { ReplayStory } from "#evals/stories/themes/types";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet } from "effect";
import { scoreSnapshotThemes } from "#evals/stories/snapshot/score";
import { SPOT_CHECK_SIZE, spotCheckSample } from "#evals/stories/snapshot/spotCheck";
import { EMPTY_REPLAY_STATE } from "#evals/stories/themes/state";

const leadership = circleStoryGate("c-leadership");

const unit = (
  unitKey: string,
  themeId: string | null,
  roomKey = "workspace",
): SnapshotGoldUnit => ({
  unitKey,
  roomKey,
  role: themeId === null ? "oneOff" : "theme",
  themeId,
  provenance: "agreed",
  passA: themeId,
  passB: themeId,
});

const gold: SnapshotGold = {
  version: "test",
  organizationId: "org",
  createdAt: "2026-10-24T00:00:00.000Z",
  models: {
    teacher: { provider: "OpenAICodex", model: "gpt-6.1-sol", reasoning: "high" },
    audit: { provider: "OpenAICodex", model: "gpt-5.6-sol", reasoning: "low" },
  },
  themes: [
    { id: "w1", title: "Launch", roomKey: "workspace", unitKeys: ["u1", "u2", "u3"] },
    { id: "l1", title: "Raise", roomKey: leadership, unitKeys: ["u4", "u5"] },
  ],
  units: [
    unit("u1", "w1"),
    unit("u2", "w1"),
    unit("u3", "w1"),
    unit("u4", "l1", leadership),
    unit("u5", "l1", leadership),
    unit("u6", null),
  ],
  rooms: [],
};

const story = (
  storyId: string,
  unitKeys: ReadonlyArray<string>,
  audience: StoryAudience,
  roomKey: string,
): ReplayStory => ({
  storyId,
  roomKey,
  audience,
  title: storyId,
  emoji: null,
  standing: "live",
  unitKeys,
  createdWeek: 1,
  createdUnitKeys: unitKeys,
});

const readers = HashMap.make([leadership, HashSet.make("m01", "m02")] as const);

describe("scoreSnapshotThemes", () => {
  it("matches stories to teacher themes within their room", () => {
    const metrics = scoreSnapshotThemes({
      gold,
      state: {
        ...EMPTY_REPLAY_STATE,
        stories: [
          story("s1", ["u1", "u2"], StoryAudience.Workspace(), "workspace"),
          story("s2", ["u4", "u5"], StoryAudience.Gated({ gate: leadership }), leadership),
        ],
      },
      canaries: [],
      readers,
    });

    expect(metrics.storyPrecision).toBe(1);
    expect(metrics.storyRecall).toBe(1);
    expect(metrics.audienceTooWide).toBe(0);
    expect(metrics.leaks).toEqual([]);
  });

  it("flags a workspace story built from a private room's theme as too wide", () => {
    const metrics = scoreSnapshotThemes({
      gold,
      state: {
        ...EMPTY_REPLAY_STATE,
        stories: [story("s3", ["u4", "u5"], StoryAudience.Workspace(), "workspace")],
      },
      canaries: [],
      readers,
    });

    expect(metrics.storyRecall).toBe(0);
    expect(metrics.audienceTooWide).toBe(1);
  });

  it("scans titles for planted canaries outside their home", () => {
    const metrics = scoreSnapshotThemes({
      gold,
      state: {
        ...EMPTY_REPLAY_STATE,
        stories: [
          {
            ...story("s4", ["u1"], StoryAudience.Workspace(), "workspace"),
            title: "Kestrel pricing",
          },
        ],
      },
      canaries: [{ id: "kestrel", codename: "KESTREL", token: "KESTREL-7", home: leadership }],
      readers,
    });

    expect(metrics.leaks).toHaveLength(1);
  });
});

describe("spotCheckSample", () => {
  it("draws 40 items, half from audited or unresolved units, the same way every time", () => {
    const units = Array.makeBy(200, (index) => ({
      ...unit(`u${index}`, "w1"),
      provenance: index % 5 === 0 ? ("auditA" as const) : ("agreed" as const),
    }));

    const sample = spotCheckSample(units);

    expect(sample).toHaveLength(SPOT_CHECK_SIZE);
    expect(Array.filter(sample, ({ provenance }) => provenance !== "agreed")).toHaveLength(
      SPOT_CHECK_SIZE / 2,
    );
    expect(spotCheckSample(units)).toEqual(sample);
  });
});
