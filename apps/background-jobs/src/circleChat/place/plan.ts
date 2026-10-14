import type { Placement } from "@reintersect/chat-structuring/rules";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { MoveDecision } from "#circleChat/place/hysteresis";
import type { LoggedDecision } from "#circleChat/place/log";
import type { PipelineRun, PipelineTrace, PlacementPipeline } from "#circleChat/types";
import { newConversationKey } from "@reintersect/chat-structuring/contract";
import { Array, HashSet, Option, pipe } from "effect";
import { currentStateOf, decideMove } from "#circleChat/place/hysteresis";

const RESUMED_SOURCE = "resumed";

export const NO_TRACE: PipelineTrace = { answers: new Map(), calls: [], scored: new Map() };

export interface PlanDecisionsOptions {
  readonly run: PipelineRun;
  readonly request: Pick<PlacementRequest, "targets" | "labels">;
  readonly nowMs: number;
}

export const planDecisions = ({ run, request, nowMs }: PlanDecisionsOptions) =>
  new Map(
    Array.filterMap(run.result.placements, (placement) =>
      Option.map(
        Array.findFirst(request.targets, ({ id }) => id === placement.messageId),
        (message): readonly [string, MoveDecision] => [
          placement.messageId,
          decideMove({ current: currentStateOf(request, message), placement, nowMs }),
        ],
      ),
    ),
  );

export interface MovesOfOptions {
  readonly run: PipelineRun;
  readonly decisions: ReadonlyMap<string, MoveDecision>;
}

export const movesOf = ({ run, decisions }: MovesOfOptions) =>
  Array.filterMap(run.result.placements, ({ messageId, conversation }) =>
    Option.liftPredicate({ messageId, conversation }, () => decisions.get(messageId) === "place"),
  );

export const titleHintsOf = (run: PipelineRun) =>
  new Map(Array.map(run.newConversations, ({ key, titleHint }) => [key, titleHint] as const));

export interface UnsettledOptions {
  readonly run: PipelineRun;
  readonly targetIds: ReadonlyArray<string>;
}

export const unsettledIds = ({ run, targetIds }: UnsettledOptions) => {
  const placed = HashSet.fromIterable(
    Array.map(run.result.placements, ({ messageId }) => messageId),
  );
  const flagged = HashSet.fromIterable([...run.failedIds, ...run.result.escalated]);

  return Array.filter(targetIds, (id) => HashSet.has(flagged, id) || !HashSet.has(placed, id));
};

export interface ResumedRunOptions {
  readonly pipeline: PlacementPipeline;
  readonly decisions: ReadonlyArray<LoggedDecision>;
}

export const resumedRun = ({ pipeline, decisions }: ResumedRunOptions): PipelineRun => {
  const placements = Array.filterMap(decisions, (decision) =>
    Option.map(
      decision.chosen,
      (conversation): Placement => ({
        messageId: decision.messageId,
        conversation,
        confidence: decision.confidence,
        provisional: decision.provisional,
        pinned: false,
        overridable: false,
        source: RESUMED_SOURCE,
        batch: Option.none(),
      }),
    ),
  );

  return {
    pipeline,
    call: {
      provider: "rules",
      model: Option.none(),
      promptVersion: Option.none(),
      costUsd: Option.none(),
      latencyMs: 0,
      fallbackReason: Option.none(),
    },
    result: {
      placements,
      escalated: Array.filterMap(placements, ({ messageId, provisional }) =>
        Option.liftPredicate(messageId, () => provisional),
      ),
    },
    newConversations: pipe(
      Array.flatMap(decisions, ({ titleHints }) => Array.fromIterable(titleHints)),
      Array.filterMap(([candidate, titleHint]) =>
        Option.map(newConversationKey(candidate), (key) => ({ key, titleHint })),
      ),
      Array.dedupeWith((left, right) => left.key === right.key),
    ),
    failedIds: Array.filterMap(decisions, ({ messageId, chosen }) =>
      Option.liftPredicate(messageId, () => Option.isNone(chosen)),
    ),
    trace: NO_TRACE,
  };
};
