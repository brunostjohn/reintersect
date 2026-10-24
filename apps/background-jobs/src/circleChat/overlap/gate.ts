import type { ProactiveBudgetReason } from "#circleChat/proactive/types";
import type { OverlapSide, OverlapVerdict } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { poolUsable } from "#circleAgent/poolStatus";
import { proactiveBudget } from "#circleChat/proactive/budgets";
import { spendAllowed } from "#circleChat/proactive/spend";

const WORKSPACE_REASONS: ReadonlyArray<ProactiveBudgetReason> = [
  "workspace_posts",
  "workspace_turns",
  "overlap_openings",
];

export const budgetVerdict = (reason: string) => ({ verdict: "budget" as const, reason });

export interface OverlapBudgetOptions {
  readonly side: Pick<OverlapSide, "scope" | "level">;
  readonly mentionedMemberIds: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const overlapBudget = ({ side, mentionedMemberIds, nowMs }: OverlapBudgetOptions) =>
  proactiveBudget({
    organizationId: side.scope.organizationId,
    teamId: side.scope.teamId,
    postId: Option.none(),
    level: side.level,
    lane: "overlap",
    stage: "detection",
    nowMs,
    mentionedMemberIds,
  });

export interface WorkspaceGateOptions {
  readonly source: OverlapSide;
  readonly nowMs: number;
}

export const workspaceGate = Effect.fn("circleChat.overlap.gate")(function* ({
  source,
  nowMs,
}: WorkspaceGateOptions) {
  const { organizationId } = source.scope;

  if (!(yield* spendAllowed(organizationId))) return Option.some(budgetVerdict("spend"));
  if (!(yield* poolUsable(organizationId))) return Option.some(budgetVerdict("pool"));

  const budget = yield* overlapBudget({ side: source, mentionedMemberIds: [], nowMs });

  if (budget.allowed || !Array.contains(WORKSPACE_REASONS, budget.reason)) {
    return Option.none<OverlapVerdict>();
  }

  return Option.some(budgetVerdict(budget.reason));
});
