import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import type { AgreementClear, SettledAsk } from "@reintersect/chat-structuring/status";
import type { ResolvableCard } from "#circleChat/cards/types";
import type { CachedPrompt } from "#circleChat/prompts/cache";
import type { TaskRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type {
  SettledLabel,
  SettledLoggedInput,
  SettledLoggedRow,
} from "#evals/structuring/replay/schema";
import type {
  AnsweredCall,
  ModelCall,
  SettledReplayLabel,
  SettledReplayResult,
} from "#evals/structuring/replay/types";
import {
  agreedProposals,
  DEFAULT_STATUS_SET,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Effect, Option } from "effect";
import { settledProblems } from "#circleChat/cards/gates";
import { runCardTask } from "#circleChat/cards/task";
import { CARD_PROMPT_NAMES } from "#circleChat/cards/tasks";
import { promptText } from "#circleChat/prompts/cache";
import {
  SettledAnswerSchema,
  STRUCTURING_SETTLED_PROMPT_VERSION,
  settledPromptParts,
} from "#circleChat/prompts/cards";
import {
  modelCallOf,
  replayCallContext,
  replayCard,
  replayPrompt,
  withReplayTrace,
} from "#evals/structuring/replay/context";
import { replayGate } from "#evals/structuring/replay/gate";
import { PRODUCTION_GATE } from "#evals/structuring/replay/types";

const SETTLED_OUTPUT_TOKENS = 400;

export interface SettledPlan {
  readonly row: SettledLoggedRow;
  readonly label: SettledReplayLabel;
  readonly card: ResolvableCard;
  readonly cleared: Option.Option<AgreementClear>;
  readonly ask: Option.Option<SettledAsk>;
  readonly prompt: CachedPrompt;
}

export const settledReplayPrompt = ({ card, messages, people, ask }: SettledLoggedInput) =>
  replayPrompt({
    task: "settled",
    cardId: card.id,
    parts: settledPromptParts({ card, messages, people, at: new Date(ask.atMs).toISOString() }),
  });

export const replayLabelOf = (row: SettledLoggedRow, label: SettledLabel): SettledReplayLabel => ({
  agreed: label.agreed,
  postId: label.postId ?? row.input.card.id,
  class: label.class,
  hard: label.hard,
  proposalIds: label.proposalIds ?? [],
  acceptIds: label.acceptIds ?? [],
  alternateIds: label.alternateIds ?? [],
});

export const planSettled = (row: SettledLoggedRow, label: SettledLabel): SettledPlan => {
  const { input } = row;
  const cleared = Option.fromNullable(input.agreementCleared);
  const card = replayCard({
    state: input.state,
    messages: input.messages,
    timedReactions: input.timedReactions,
    statusSet: DEFAULT_STATUS_SET,
    agreementCleared: cleared,
  });

  return {
    row,
    label: replayLabelOf(row, label),
    card,
    cleared,
    ask: settledAsk({
      acted: card.asks.acted,
      state: input.state,
      cleared,
      reactions: input.timedReactions,
      lastAsk: Option.none(),
      nowMs: input.ask.atMs,
    }),
    prompt: settledReplayPrompt(input),
  };
};

export interface SettledCallsOptions {
  readonly plans: ReadonlyArray<SettledPlan>;
  readonly route: TaskRoute;
}

export const settledCalls = ({ plans, route }: SettledCallsOptions) =>
  Array.flatMap(plans, ({ ask, prompt }) =>
    Option.match(ask, {
      onNone: (): ReadonlyArray<PlannedCall> => [],
      onSome: () => {
        const call: PlannedCall = {
          label: "settled",
          model: route.primary.model,
          reasoning: route.primary.reasoning,
          prompt: promptText(prompt),
          outputTokens: SETTLED_OUTPUT_TOKENS,
        };

        return [call, { ...call, label: "settled repair (at most)" }];
      },
    }),
  );

interface SettledModelOptions {
  readonly plan: SettledPlan;
  readonly route: TaskRoute;
}

const runSettledModel = ({ plan, route }: SettledModelOptions) =>
  runCardTask({
    spec: {
      task: "settled",
      schema: SettledAnswerSchema,
      prompt: plan.prompt,
      promptName: CARD_PROMPT_NAMES.settled,
      promptVersion: STRUCTURING_SETTLED_PROMPT_VERSION,
      validate: settledProblems(plan.row.input.messages),
    },
    route,
    context: replayCallContext("settled"),
  }).pipe(
    withReplayTrace("settled", plan.row.id),
    Effect.map(({ primary }) => primary),
  );

const passes = (plan: SettledPlan) => (output: SettledOutput) =>
  Array.isNonEmptyReadonlyArray(
    agreedProposals({
      output,
      messages: plan.row.input.messages,
      reactions: plan.row.input.timedReactions,
    }),
  );

export interface ReplaySettledOptions {
  readonly plan: SettledPlan;
  readonly route: TaskRoute;
  readonly reused: Option.Option<AnsweredCall<SettledOutput>>;
}

export const replaySettled = Effect.fn("evals.structuring.replay.settled")(function* ({
  plan,
  route,
  reused,
}: ReplaySettledOptions) {
  const { row } = plan;

  const call = yield* Option.match(plan.ask, {
    onNone: () => Effect.succeed<ModelCall<SettledOutput>>({ _tag: "NotAsked" }),
    onSome: () =>
      Option.match(reused, {
        onSome: (answered) => Effect.succeed<ModelCall<SettledOutput>>(answered),
        onNone: () => Effect.map(runSettledModel({ plan, route }), modelCallOf),
      }),
  });
  const last = call._tag === "Answered" ? Option.fromNullable(call.last) : Option.none();
  const valid = Option.filter(last, () => call._tag === "Answered" && call.valid);
  const gates = {
    messages: replayGate({ ...plan, output: valid, gate: "messages" }),
    reactions: replayGate({ ...plan, output: valid, gate: "reactions" }),
  };
  const production = gates[PRODUCTION_GATE];

  return {
    id: row.id,
    label: plan.label,
    logged: {
      promptVersion: row.promptVersion,
      outcome: row.outcome,
      trigger: row.input.ask.trigger,
      agreed: row.output?.agreed ?? null,
      serviceTier: row.input.serviceTier ?? null,
    },
    trigger: Option.getOrNull(Option.map(plan.ask, ({ trigger }) => trigger)),
    answer: call,
    gates,
    stages: {
      model: Option.exists(last, passes(plan)),
      validated: Option.exists(valid, passes(plan)),
      anchored: production.anchoredProposalId !== null,
      recorded: production.recordedProposalId !== null,
    },
  } satisfies SettledReplayResult;
});
