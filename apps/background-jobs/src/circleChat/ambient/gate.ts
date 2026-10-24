import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { Effect, Either, Option } from "effect";
import { poolUsable } from "#circleAgent/poolStatus";
import { openCircle } from "#circleChat/place/circle";
import { proactiveBudget } from "#circleChat/proactive/budgets";
import { loadCalibration } from "#circleChat/proactive/calibration";
import { isProactiveLevel, PROACTIVE_LEVEL_POLICY } from "#circleChat/proactive/levels";
import { circleAgentProactiveEnabled, jevCallAllowed } from "#circleChat/proactive/spend";
import { evaluateOrganizationFlag } from "#memory/flag";
import { AmbientGate } from "./types.ts";

export const AMBIENT_JEV_CAP_REASON = "jev_calls";

export interface OpenAmbientGateOptions {
  readonly teamId: string;
  readonly nowMs: number;
}

export const openAmbientGate = Effect.fn("circleChat.ambient.gate")(function* ({
  teamId,
  nowMs,
}: OpenAmbientGateOptions) {
  const enabled = yield* circleAgentProactiveEnabled;

  if (!enabled) return AmbientGate.Closed({ reason: "disabled" });

  const opened = yield* openCircle(teamId, { work: "local" });

  if (Either.isLeft(opened)) return AmbientGate.Closed({ reason: "circle" });

  const scope = opened.right;

  if (!isProactiveLevel(scope.level)) return AmbientGate.Closed({ reason: "mentions" });

  const agentOn = yield* evaluateOrganizationFlag({
    flag: CIRCLE_AGENT_FLAG,
    organizationId: scope.organizationId,
  });

  if (!agentOn) return AmbientGate.Closed({ reason: "agent_off" });

  const calibration = yield* loadCalibration({ teamId, nowMs });
  const level = calibration.effectiveLevel(scope.level);

  if (!isProactiveLevel(level)) return AmbientGate.Closed({ reason: "mentions" });

  const pool = yield* poolUsable(scope.organizationId);

  if (!pool) return AmbientGate.Closed({ reason: "pool" });

  const open = { scope, level, thresholds: PROACTIVE_LEVEL_POLICY[level].jevThresholds };
  const budget = yield* proactiveBudget({
    organizationId: scope.organizationId,
    teamId,
    postId: Option.none(),
    level,
    lane: "ambient",
    stage: "detection",
    nowMs,
    mentionedMemberIds: [],
  });

  if (!budget.allowed) return AmbientGate.Capped({ ...open, reason: budget.reason });

  const allowed = yield* jevCallAllowed(scope.organizationId);

  return allowed
    ? AmbientGate.Open(open)
    : AmbientGate.Capped({ ...open, reason: AMBIENT_JEV_CAP_REASON });
});
