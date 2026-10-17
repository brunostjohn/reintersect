import type { CandidateCard } from "@reintersect/chat-structuring/contract";
import type { Placement, PlacementBatch } from "@reintersect/chat-structuring/rules";
import type { ScoredCandidate, ScoredTarget } from "@reintersect/chat-structuring/scorer";
import type { MessageFiling } from "@reintersect/effect/schema/circleChat";
import type { MoveDecision } from "#circleChat/place/hysteresis";
import type { LoggedPass, NewConversationHint, PipelineRun, ShadowRun } from "#circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import {
  newConversationKey,
  STRUCTURING_CONTRACT_VERSION,
} from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { SCORER_VERSION } from "@reintersect/chat-structuring/scorer";
import { Array, Option, pipe } from "effect";
import { placementTier } from "#circleChat/place/cascade";

export type PlacementOutcome =
  | "applied"
  | "logged"
  | "skipped_explicit"
  | "skipped_person"
  | "stale"
  | "failed"
  | "unavailable";

export type PlacementRole = "primary" | "shadow";

export interface PlacementLogRow {
  readonly id: string;
  readonly teamId: string;
  readonly messageId: string;
  readonly requestKey: string;
  readonly pass: LoggedPass;
  readonly role: PlacementRole;
  readonly pipeline: string;
  readonly provider: string;
  readonly tier: number | null;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly rulesVersion: string | null;
  readonly scorerVersion: string | null;
  readonly contractVersion: string;
  readonly candidates: string;
  readonly chosen: string | null;
  readonly confidence: number | null;
  readonly provisional: boolean;
  readonly outcome: PlacementOutcome;
  readonly fallbackReason: string | null;
  readonly filing: MessageFiling;
  readonly batchId: string | null;
  readonly batchPosition: number | null;
  readonly inBatchRef: string | null;
  readonly rule: string | null;
  readonly rawChosen: string | null;
  readonly rawConfidence: number | null;
  readonly moveDecision: MoveDecision | null;
  readonly calls: string | null;
  readonly latencyMs: number;
  readonly costUsd: number | null;
}

export interface LogTarget {
  readonly messageId: string;
  readonly filing: MessageFiling;
}

export interface LogRowsContext {
  readonly teamId: string;
  readonly requestKey: string;
  readonly pass: LoggedPass;
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly targets: ReadonlyArray<LogTarget>;
}

export const SOURCE_EXCLUDED = "source_excluded";

export const FINAL_FAILURE = "final_failure";

const PSEUDO_SOURCES = {
  Card: "card",
  InBatch: "inBatch",
  New: "new",
  Smalltalk: "smalltalk",
} as const satisfies Record<ScoredCandidate["kind"], string>;

const scoreFields = ({ score, features }: ScoredCandidate) => ({ score, features });

export interface CandidatesJsonOptions {
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly chosen: Option.Option<NewConversationHint>;
  readonly scored: Option.Option<ScoredTarget>;
}

export const candidatesJson = ({ cards, chosen, scored }: CandidatesJsonOptions) => {
  const candidates = Option.match(scored, {
    onNone: (): ReadonlyArray<ScoredCandidate> => [],
    onSome: (target) => target.candidates,
  });
  const scoreOf = (key: string) =>
    Option.match(
      Array.findFirst(candidates, ({ candidate }) => candidate === key),
      { onNone: () => ({}), onSome: scoreFields },
    );

  return JSON.stringify([
    ...Array.map(cards, ({ id, candidateSource, retrievalRank }) => ({
      candidate: id,
      candidateSource,
      retrievalRank: retrievalRank ?? null,
      ...scoreOf(id),
    })),
    ...Array.map(
      Array.filter(candidates, ({ kind }) => kind !== "Card"),
      (candidate) => ({
        candidate: candidate.candidate,
        candidateSource: PSEUDO_SOURCES[candidate.kind],
        ...scoreFields(candidate),
      }),
    ),
    ...Option.toArray(
      Option.map(chosen, ({ key, titleHint }) => ({
        candidate: `new:${key}`,
        candidateSource: "new",
        titleHint,
      })),
    ),
  ]);
};

const blankRow = (
  context: LogRowsContext,
  target: LogTarget,
  role: PlacementRole,
): PlacementLogRow => ({
  id: createId(),
  teamId: context.teamId,
  messageId: target.messageId,
  requestKey: context.requestKey,
  pass: context.pass,
  role,
  pipeline: "none",
  provider: "none",
  tier: null,
  model: null,
  promptVersion: null,
  rulesVersion: null,
  scorerVersion: null,
  contractVersion: STRUCTURING_CONTRACT_VERSION,
  candidates: candidatesJson({
    cards: context.cards,
    chosen: Option.none(),
    scored: Option.none(),
  }),
  chosen: null,
  confidence: null,
  provisional: false,
  outcome: "logged",
  fallbackReason: null,
  filing: target.filing,
  batchId: context.requestKey,
  batchPosition: null,
  inBatchRef: null,
  rule: null,
  rawChosen: null,
  rawConfidence: null,
  moveDecision: null,
  calls: null,
  latencyMs: 0,
  costUsd: null,
});

const versionsOf = (run: PipelineRun) => ({
  promptVersion: Option.getOrNull(run.call.promptVersion),
  ...(run.pipeline === "cascade"
    ? { rulesVersion: RULES_VERSION, scorerVersion: SCORER_VERSION }
    : {}),
});

interface OutcomeOptions {
  readonly role: PlacementRole;
  readonly placed: Option.Option<Placement>;
  readonly decision: Option.Option<MoveDecision>;
}

const outcomeOf = ({ role, placed, decision }: OutcomeOptions): PlacementOutcome => {
  if (Option.isNone(placed)) return "failed";
  if (role === "primary" && Option.contains(decision, "confirm")) return "applied";

  return "logged";
};

const batchField = <A>(
  placed: Option.Option<Placement>,
  field: (batch: PlacementBatch) => Option.Option<A>,
) => Option.getOrNull(Option.flatMap(placed, ({ batch }) => Option.flatMap(batch, field)));

export interface RunRowsOptions {
  readonly context: LogRowsContext;
  readonly run: PipelineRun;
  readonly role: PlacementRole;
  readonly decisions: ReadonlyMap<string, MoveDecision>;
}

export const runRows = ({ context, run, role, decisions }: RunRowsOptions) => {
  const byMessage = new Map(
    Array.map(run.result.placements, (placement) => [placement.messageId, placement] as const),
  );
  const cost = Option.map(run.call.costUsd, (usd) => usd / Math.max(1, context.targets.length));
  const calls = Option.liftPredicate(run.trace.calls, Array.isNonEmptyReadonlyArray);

  return Array.map(context.targets, (target): PlacementLogRow => {
    const placed = Option.fromNullable(byMessage.get(target.messageId));
    const raw = Option.fromNullable(run.trace.answers.get(target.messageId));
    const chosenNew = pipe(
      placed,
      Option.flatMap(({ conversation }) => newConversationKey(conversation)),
      Option.flatMap((key) => Array.findFirst(run.newConversations, (hint) => hint.key === key)),
    );

    return {
      ...blankRow(context, target, role),
      ...versionsOf(run),
      pipeline: run.pipeline,
      provider: run.call.provider,
      tier: Option.getOrNull(
        Option.filter(
          Option.map(placed, ({ source }) => placementTier(source)),
          () => run.pipeline === "cascade",
        ),
      ),
      model: Option.getOrNull(run.call.model),
      candidates: candidatesJson({
        cards: context.cards,
        chosen: chosenNew,
        scored: Option.fromNullable(run.trace.scored.get(target.messageId)),
      }),
      chosen: Option.getOrNull(Option.map(placed, ({ conversation }) => conversation)),
      confidence: Option.getOrNull(Option.map(placed, ({ confidence }) => confidence)),
      provisional: Option.exists(placed, ({ provisional }) => provisional),
      outcome: outcomeOf({
        role,
        placed,
        decision: Option.fromNullable(decisions.get(target.messageId)),
      }),
      fallbackReason: Option.getOrNull(run.call.fallbackReason),
      batchPosition: batchField(placed, ({ position }) => position),
      inBatchRef: batchField(placed, ({ inBatchRef }) => inBatchRef),
      rule: Option.getOrNull(Option.map(placed, ({ source }) => source)),
      rawChosen: Option.getOrNull(Option.map(raw, ({ conversation }) => conversation)),
      rawConfidence: Option.getOrNull(Option.map(raw, ({ confidence }) => confidence)),
      moveDecision: decisions.get(target.messageId) ?? null,
      calls: Option.getOrNull(Option.map(calls, (records) => JSON.stringify(records))),
      latencyMs: run.call.latencyMs,
      costUsd: Option.getOrNull(cost),
    };
  });
};

export const shadowRows = (context: LogRowsContext, shadow: ShadowRun) =>
  shadow._tag === "Ran"
    ? runRows({
        context,
        run: shadow.run,
        role: "shadow",
        decisions: new Map(),
      })
    : Array.map(
        context.targets,
        (target): PlacementLogRow => ({
          ...blankRow(context, target, "shadow"),
          pipeline: shadow.pipeline,
          outcome: shadow._tag === "Unavailable" ? "unavailable" : "failed",
        }),
      );

export interface MentionRowOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly target: LogTarget;
  readonly chosen: string;
  readonly rule: string;
  readonly candidates: string;
}

export const mentionRow = ({
  teamId,
  requestKey,
  target,
  chosen,
  rule,
  candidates,
}: MentionRowOptions): PlacementLogRow => ({
  ...blankRow(
    { teamId, requestKey, pass: "mention", cards: [], targets: [target] },
    target,
    "primary",
  ),
  pipeline: "mention",
  provider: "rules",
  candidates,
  chosen,
  rule,
});

export interface ReasonRowsOptions {
  readonly pipeline: string;
  readonly outcome: PlacementOutcome;
  readonly fallbackReason: string;
}

export const reasonRows = (context: LogRowsContext, options: ReasonRowsOptions) =>
  Array.map(
    context.targets,
    (target): PlacementLogRow => ({
      ...blankRow(context, target, "primary"),
      ...options,
      candidates: "[]",
    }),
  );
