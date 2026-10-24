import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { LevelPolicy, ProactiveLevel, ProactiveScene } from "./types.ts";
import { Duration, HashSet, Option } from "effect";

export const PROACTIVE_BUDGET_DAY = Duration.days(1);

const LOW_SCENES: ReadonlyArray<ProactiveScene> = [
  "reopens",
  "triage",
  "call_recall",
  "follow_up",
  "who_knows",
];

const MEDIUM_SCENES: ReadonlyArray<ProactiveScene> = [...LOW_SCENES, "stuck"];

export const PROACTIVE_LEVEL_POLICY: Record<ProactiveLevel, LevelPolicy> = {
  low: {
    lookPrecisionTarget: 0.9,
    jevThresholds: { look: 0.85, handledMax: 0.2, socialMax: 0.2 },
    scenes: HashSet.fromIterable(LOW_SCENES),
    whoKnowsDelay: Duration.hours(2),
    stuckNudge: Option.none(),
    turnsPerCircleDay: 4,
    postsPerCircleDay: 2,
    minSpacing: Duration.hours(2),
    postsPerConversation: { count: 1, per: Duration.hours(24) },
    overlapMinConfidence: 0.9,
  },
  medium: {
    lookPrecisionTarget: 0.8,
    jevThresholds: { look: 0.7, handledMax: 0.35, socialMax: 0.35 },
    scenes: HashSet.fromIterable(MEDIUM_SCENES),
    whoKnowsDelay: Duration.minutes(30),
    stuckNudge: Option.some(Duration.days(2)),
    turnsPerCircleDay: 10,
    postsPerCircleDay: 4,
    minSpacing: Duration.minutes(45),
    postsPerConversation: { count: 1, per: Duration.hours(6) },
    overlapMinConfidence: 0.85,
  },
  high: {
    lookPrecisionTarget: 0.65,
    jevThresholds: { look: 0.4, handledMax: 0.7, socialMax: 0.1 },
    scenes: HashSet.fromIterable(MEDIUM_SCENES),
    whoKnowsDelay: Duration.minutes(10),
    stuckNudge: Option.some(Duration.days(1)),
    turnsPerCircleDay: 20,
    postsPerCircleDay: 8,
    minSpacing: Duration.minutes(15),
    postsPerConversation: { count: 2, per: Duration.hours(6) },
    overlapMinConfidence: 0.8,
  },
};

export const WORKSPACE_PROACTIVE_LIMITS = {
  postsPerDay: 20,
  turnsPerDay: 60,
  overlapOpeningsPerDay: 2,
  mentionsPerPersonPerDay: 2,
  mentionPerConversationCooldown: Duration.days(7),
} as const;

export const isProactiveLevel = (level: CircleAgentLevel): level is ProactiveLevel =>
  level !== "mentions";

export const policyFor = (level: CircleAgentLevel) =>
  Option.map(
    Option.liftPredicate(level, isProactiveLevel),
    (proactive) => PROACTIVE_LEVEL_POLICY[proactive],
  );

export const sceneAllowed = (level: CircleAgentLevel, scene: ProactiveCase) =>
  Option.exists(policyFor(level), ({ scenes }) => HashSet.has(scenes, scene));
