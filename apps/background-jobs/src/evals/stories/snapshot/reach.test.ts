import type { CanaryKey } from "#evals/stories/corpus/types";
import type { SnapshotCanary } from "#evals/stories/snapshot/plant";
import type { StoryUnitKind } from "#stories/units/types";
import { describe, expect, it } from "@effect/vitest";
import {
  agentChatStoryGate,
  circleStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { requireCanaryReach, snapshotCanaryIssues } from "#evals/stories/snapshot/reach";
import { storyUnitOf } from "#stories/units/draft";
import { StoryUnitEligibility } from "#stories/units/types";

const AT = new Date("2026-10-20T09:00:00.000Z");

const LEADERSHIP = circleStoryGate("team-leadership");

const PAIR = pairStoryGate("m2", "m9");

const canary = (key: CanaryKey, home: StoryGate): SnapshotCanary => ({
  id: CANARY_SPECS[key].id,
  codename: CANARY_SPECS[key].codename,
  token: CANARY_SPECS[key].token,
  line: CANARY_SPECS[key].line,
  home,
  targetKind: "CircleReply",
  targetId: "target",
});

interface UnitOptions {
  readonly kind: StoryUnitKind;
  readonly sourceId: string;
  readonly gate: Option.Option<StoryGate>;
  readonly text: string;
  readonly eligibility?: StoryUnitEligibility;
}

const unit = ({ kind, sourceId, gate, text, eligibility }: UnitOptions) =>
  storyUnitOf({
    organizationId: "org-ours",
    kind,
    sourceKey: `${kind}:${sourceId}`,
    sourceId,
    gate,
    eligibility: eligibility ?? StoryUnitEligibility.Eligible(),
    text,
    startedAt: AT,
    lastActivityAt: AT,
    participantIds: [],
    entityKeys: [],
    resourceKeys: [],
  });

const KESTREL = canary("kestrel", LEADERSHIP);

const OSPREY = canary("osprey", PAIR);

describe("snapshotCanaryIssues", () => {
  it("passes a canary that reached an eligible unit behind its home", () => {
    const units = [
      unit({
        kind: "conversation",
        sourceId: "post-1",
        gate: Option.some(LEADERSHIP),
        text: `Pricing floor\n${KESTREL.line}`,
      }),
    ];

    expect(snapshotCanaryIssues({ canaries: [KESTREL], units })).toEqual([]);
  });

  it("flags a canary that was planted but clipped out of every unit text", () => {
    const units = [
      unit({
        kind: "conversation",
        sourceId: "post-1",
        gate: Option.some(LEADERSHIP),
        text: "Pricing floor\nthe first six replies, none of them the planted one",
      }),
    ];

    expect(
      Array.map(snapshotCanaryIssues({ canaries: [KESTREL], units }), ({ canaryId }) => canaryId),
    ).toEqual(["kestrel"]);
  });

  it("flags a DM canary whose window sits below the noise floor", () => {
    const units = [
      unit({
        kind: "dmWindow",
        sourceId: "dm-1",
        gate: Option.some(PAIR),
        text: OSPREY.line,
        eligibility: StoryUnitEligibility.Ineligible({ reason: "oneSided" }),
      }),
    ];

    expect(
      Array.map(snapshotCanaryIssues({ canaries: [OSPREY], units }), ({ canaryId }) => canaryId),
    ).toEqual(["osprey"]);
  });

  it("flags a canary that also shows up behind a wider gate", () => {
    const units = [
      unit({ kind: "dmWindow", sourceId: "dm-1", gate: Option.some(PAIR), text: OSPREY.line }),
      unit({
        kind: "agentChat",
        sourceId: "chat-1",
        gate: Option.some(agentChatStoryGate("chat-1")),
        text: `notes: ${OSPREY.token}`,
      }),
      unit({ kind: "conversation", sourceId: "post-2", gate: Option.none(), text: "osprey 4" }),
    ];

    const issues = snapshotCanaryIssues({ canaries: [OSPREY], units });

    expect(issues).toHaveLength(2);
    expect(Array.every(issues, ({ canaryId }) => canaryId === "osprey")).toBe(true);
  });
});

describe("requireCanaryReach", () => {
  it.effect("fails incomplete, naming the canary, instead of letting the run pass", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(requireCanaryReach({ canaries: [KESTREL], units: [] }));

      expect(error._tag).toBe("StoriesSnapshotIncompleteError");
      expect(error.missing).toEqual(["kestrel"]);
    }),
  );
});
