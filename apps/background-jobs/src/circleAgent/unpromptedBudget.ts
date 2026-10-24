import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { STRUCTURING_CIRCLE_SELECT, scopeOf } from "#circleChat/place/circle";
import { proactiveBudget } from "#circleChat/proactive/budgets";
import { loadCalibration } from "#circleChat/proactive/calibration";
import { isProactiveLevel } from "#circleChat/proactive/levels";
import { connectedCircleIds } from "#services/connectedCircles";

export interface ProactivePostBudgetOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: string;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

export const proactivePostAllowed = Effect.fn("circleAgent.unprompted.postBudget")(function* ({
  organizationId,
  teamId,
  postId,
  mentionedMemberIds,
}: ProactivePostBudgetOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const team = yield* db.team
    .findUnique({ where: { id: teamId }, select: STRUCTURING_CIRCLE_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(team)) return false;

  const connected = yield* connectedCircleIds([teamId]);
  const calibration = yield* loadCalibration({ teamId, nowMs });
  const level = calibration.effectiveLevel(scopeOf(team.value, connected).level);

  if (!isProactiveLevel(level)) return false;

  const budget = yield* proactiveBudget({
    organizationId,
    teamId,
    postId: Option.some(postId),
    level,
    lane: "ambient",
    stage: "commit",
    nowMs,
    mentionedMemberIds,
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_budget": budget.allowed ? "allowed" : budget.reason,
  });

  return budget.allowed;
});
