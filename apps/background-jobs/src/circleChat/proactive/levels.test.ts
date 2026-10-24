import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, HashSet, Option } from "effect";
import {
  PROACTIVE_LEVEL_POLICY,
  policyFor,
  sceneAllowed,
  WORKSPACE_PROACTIVE_LIMITS,
} from "./levels.ts";

const LEVELS = ["low", "medium", "high"] as const;

const minutes = (duration: Duration.Duration) => Duration.toMinutes(duration);

describe("PROACTIVE_LEVEL_POLICY", () => {
  it("loosens every threshold and budget from low to high", () => {
    const rows = Array.map(LEVELS, (level) => {
      const policy = PROACTIVE_LEVEL_POLICY[level];

      return {
        level,
        lookPrecisionTarget: policy.lookPrecisionTarget,
        jevThresholds: policy.jevThresholds,
        whoKnowsDelayMinutes: minutes(policy.whoKnowsDelay),
        stuckNudgeMinutes: Option.getOrNull(Option.map(policy.stuckNudge, minutes)),
        turnsPerCircleDay: policy.turnsPerCircleDay,
        postsPerCircleDay: policy.postsPerCircleDay,
        minSpacingMinutes: minutes(policy.minSpacing),
        postsPerConversation: policy.postsPerConversation.count,
        conversationWindowMinutes: minutes(policy.postsPerConversation.per),
        overlapMinConfidence: policy.overlapMinConfidence,
      };
    });

    expect(rows).toEqual([
      {
        level: "low",
        lookPrecisionTarget: 0.9,
        jevThresholds: { look: 0.85, handledMax: 0.2, socialMax: 0.2 },
        whoKnowsDelayMinutes: 120,
        stuckNudgeMinutes: null,
        turnsPerCircleDay: 4,
        postsPerCircleDay: 2,
        minSpacingMinutes: 120,
        postsPerConversation: 1,
        conversationWindowMinutes: 24 * 60,
        overlapMinConfidence: 0.9,
      },
      {
        level: "medium",
        lookPrecisionTarget: 0.8,
        jevThresholds: { look: 0.7, handledMax: 0.35, socialMax: 0.35 },
        whoKnowsDelayMinutes: 30,
        stuckNudgeMinutes: 2 * 24 * 60,
        turnsPerCircleDay: 10,
        postsPerCircleDay: 4,
        minSpacingMinutes: 45,
        postsPerConversation: 1,
        conversationWindowMinutes: 6 * 60,
        overlapMinConfidence: 0.85,
      },
      {
        level: "high",
        lookPrecisionTarget: 0.65,
        jevThresholds: { look: 0.4, handledMax: 0.7, socialMax: 0.1 },
        whoKnowsDelayMinutes: 10,
        stuckNudgeMinutes: 24 * 60,
        turnsPerCircleDay: 20,
        postsPerCircleDay: 8,
        minSpacingMinutes: 15,
        postsPerConversation: 2,
        conversationWindowMinutes: 6 * 60,
        overlapMinConfidence: 0.8,
      },
    ]);
  });

  it("keeps the workspace limits shared by every level", () => {
    expect({
      ...WORKSPACE_PROACTIVE_LIMITS,
      mentionPerConversationCooldown: Duration.toHours(
        WORKSPACE_PROACTIVE_LIMITS.mentionPerConversationCooldown,
      ),
    }).toEqual({
      postsPerDay: 20,
      turnsPerDay: 60,
      overlapOpeningsPerDay: 2,
      mentionsPerPersonPerDay: 2,
      mentionPerConversationCooldown: 7 * 24,
    });
  });
});

describe("policyFor", () => {
  it("has no policy for mentions, and the table row for every other level", () => {
    expect(Option.isNone(policyFor("mentions"))).toBe(true);
    expect(Array.map(LEVELS, (level) => Option.getOrNull(policyFor(level)))).toEqual(
      Array.map(LEVELS, (level) => PROACTIVE_LEVEL_POLICY[level]),
    );
  });
});

describe("sceneAllowed", () => {
  it("opens the low scenes at low and adds stuck from medium", () => {
    const low = ["reopens", "triage", "call_recall", "follow_up", "who_knows"] as const;

    expect(Array.every(low, (scene) => sceneAllowed("low", scene))).toBe(true);
    expect(sceneAllowed("low", "stuck")).toBe(false);
    expect(sceneAllowed("medium", "stuck")).toBe(true);
    expect(Array.every([...low, "stuck" as const], (scene) => sceneAllowed("high", scene))).toBe(
      true,
    );
    expect(HashSet.size(PROACTIVE_LEVEL_POLICY.high.scenes)).toBe(
      HashSet.size(PROACTIVE_LEVEL_POLICY.medium.scenes),
    );
  });

  it("allows nothing at mentions and never the retired or lane-only cases", () => {
    expect(sceneAllowed("mentions", "who_knows")).toBe(false);
    expect(
      Array.some(["low", "medium", "high"] as const, (level) =>
        Array.some(["answerable", "same_topic", "overlap"] as const, (scene) =>
          sceneAllowed(level, scene),
        ),
      ),
    ).toBe(false);
  });
});
