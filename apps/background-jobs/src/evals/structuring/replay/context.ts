import type { ChatMessage, StatusSet } from "@reintersect/chat-structuring/contract";
import type {
  AgreementClear,
  ReactionEvidence,
  TimedReaction,
} from "@reintersect/chat-structuring/status";
import type { CardTaskAttempt } from "#circleChat/cards/task";
import type { CardState, CardTaskKind, ResolvableCard } from "#circleChat/cards/types";
import type { PromptParts } from "#circleChat/prompts/cache";
import type { TaskRoute } from "#circleChat/route/types";
import type { ModelCall } from "#evals/structuring/replay/types";
import { Array, Effect, Option } from "effect";
import { derivedAsks } from "#circleChat/load/cards";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import { withStructuringTrace } from "#circleChat/route/observability";
import { loadEvalTaskRoute } from "#evals/structuring/routes";

export const REPLAY_SCOPE_ID = "structuring-replay";

export interface ReplayPromptOptions {
  readonly task: CardTaskKind;
  readonly cardId: string;
  readonly parts: PromptParts;
}

export const replayPrompt = ({ task, cardId, parts }: ReplayPromptOptions) => ({
  ...parts,
  cacheKey: structuringCacheKey({ task, scopeId: cardId }),
});

export const replayRoute = (task: "settled" | "status") =>
  Effect.map(loadEvalTaskRoute(task), (route): TaskRoute => ({ ...route, shadow: Option.none() }));

export const replayCallContext = (task: "settled" | "status") => ({
  organizationId: REPLAY_SCOPE_ID,
  teamId: REPLAY_SCOPE_ID,
  task,
  pass: "card",
});

export const withReplayTrace = (task: "settled" | "status", rowId: string) =>
  withStructuringTrace({
    context: { ...replayCallContext(task), role: "primary" },
    requestKey: rowId,
    privacy: true,
  });

export interface ReplayCardOptions {
  readonly state: CardState;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly timedReactions: ReadonlyArray<TimedReaction>;
  readonly statusSet: StatusSet;
  readonly agreementCleared: Option.Option<AgreementClear>;
}

export const replayCard = ({
  state,
  messages,
  timedReactions,
  statusSet,
  agreementCleared,
}: ReplayCardOptions): ResolvableCard => ({
  state,
  messages,
  reactions: Array.map(
    timedReactions,
    ({ atMs, actorId }): ReactionEvidence => ({ _tag: "Reaction", atMs, actorId }),
  ),
  statusSet,
  heardSinceMs: state.phaseChangedAtMs,
  agreementCleared,
  asks: derivedAsks(messages),
});

export const modelCallOf = <A>(attempt: Option.Option<CardTaskAttempt<A>>): ModelCall<A> =>
  Option.match(attempt, {
    onNone: (): ModelCall<A> => ({ _tag: "Failed" }),
    onSome: (answered): ModelCall<A> => ({
      _tag: "Answered",
      first: Option.getOrNull(answered.first),
      firstProblems: answered.firstProblems,
      last: Option.getOrNull(answered.last),
      problems: answered.problems,
      repaired: answered.repaired,
      valid: Option.isSome(answered.output),
      costUsd: Option.getOrNull(answered.costUsd),
      latencyMs: answered.latencyMs,
      fallbackReason: Option.getOrNull(answered.fallbackReason),
    }),
  });
