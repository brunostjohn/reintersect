import type { StatusOutput, StatusSet } from "@reintersect/chat-structuring/contract";
import type { ResolvableCard } from "#circleChat/cards/types";
import type { CachedPrompt } from "#circleChat/prompts/cache";
import type { TaskRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { StatusLoggedInput, StatusLoggedRow } from "#evals/structuring/replay/schema";
import type {
  StatusLabel,
  StatusReading,
  StatusReplayResult,
} from "#evals/structuring/replay/types";
import { phaseOfStatus } from "@reintersect/chat-structuring/status";
import { Array, Effect, Option } from "effect";
import { relayProblems } from "#circleChat/cards/externalRelay";
import { statusProblems } from "#circleChat/cards/gates";
import { resolveCardStatus } from "#circleChat/cards/resolve";
import { isRoomWait } from "#circleChat/cards/status";
import { runCardTask } from "#circleChat/cards/task";
import { CARD_PROMPT_NAMES } from "#circleChat/cards/tasks";
import { writtenMessage } from "#circleChat/load/cards";
import { promptText } from "#circleChat/prompts/cache";
import {
  requestClosePromptParts,
  STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
  StatusAnswerSchema,
  statusPromptParts,
} from "#circleChat/prompts/cards";
import {
  modelCallOf,
  replayCallContext,
  replayCard,
  replayPrompt,
  withReplayTrace,
} from "#evals/structuring/replay/context";

const STATUS_OUTPUT_TOKENS = 200;

export interface StatusPlan {
  readonly row: StatusLoggedRow;
  readonly label: StatusLabel;
  readonly card: ResolvableCard;
  readonly nowMs: number;
  readonly prompt: CachedPrompt;
}

export const statusReplayPrompt = (
  { card, messages, people, statusSet, closingReplyIds, externalWaits = [] }: StatusLoggedInput,
  nowMs: number,
) => {
  const input = { card, messages, people, at: new Date(nowMs).toISOString(), externalWaits };

  return replayPrompt({
    task: "status",
    cardId: card.id,
    parts:
      closingReplyIds === undefined
        ? statusPromptParts(input, statusSet)
        : requestClosePromptParts(input, statusSet),
  });
};

export const planStatus = (row: StatusLoggedRow, label: StatusLabel): StatusPlan => {
  const { input } = row;
  const nowMs = Date.parse(row.createdAt);

  return {
    row,
    label,
    nowMs,
    card: replayCard({
      state: input.state,
      messages: input.messages,
      timedReactions: input.timedReactions,
      statusSet: input.statusSet,
      agreementCleared: Option.none(),
    }),
    prompt: statusReplayPrompt(input, nowMs),
  };
};

export interface StatusCallsOptions {
  readonly plans: ReadonlyArray<StatusPlan>;
  readonly route: TaskRoute;
}

export const statusCalls = ({ plans, route }: StatusCallsOptions) =>
  Array.flatMap(plans, ({ prompt }): ReadonlyArray<PlannedCall> => {
    const call: PlannedCall = {
      label: "status",
      model: route.primary.model,
      reasoning: route.primary.reasoning,
      prompt: promptText(prompt),
      outputTokens: STATUS_OUTPUT_TOKENS,
    };

    return [call, { ...call, label: "status repair (at most)" }];
  });

const readingOf = (statusSet: StatusSet, output: StatusOutput) =>
  Option.map(
    phaseOfStatus(statusSet, output.statusId),
    (phase): StatusReading => ({
      phase,
      waitingOn: output.waitingOn,
      waitingOnRoom: output.waitingOnRoom,
    }),
  );

export interface ReplayStatusOptions {
  readonly plan: StatusPlan;
  readonly route: TaskRoute;
}

export const replayStatus = Effect.fn("evals.structuring.replay.status")(function* ({
  plan,
  route,
}: ReplayStatusOptions) {
  const { row, card, nowMs } = plan;
  const { messages, statusSet, state, externalWaits = [] } = row.input;
  const closingReplies = Option.fromNullable(row.input.closingReplyIds);
  const closesRequest = Option.isSome(closingReplies);
  const statusValid = statusProblems({
    statusSet,
    messages: Array.map(messages, writtenMessage),
    closesRequest,
  });
  const relayValid = relayProblems({ waits: externalWaits, messages });

  const { primary } = yield* runCardTask({
    spec: {
      task: "status",
      schema: StatusAnswerSchema,
      prompt: plan.prompt,
      promptName: CARD_PROMPT_NAMES.status,
      promptVersion: closesRequest
        ? STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION
        : STRUCTURING_STATUS_PROMPT_VERSION,
      validate: (output) => [...statusValid(output), ...relayValid(output)],
    },
    route,
    context: replayCallContext("status"),
  }).pipe(withReplayTrace("status", row.id));
  const resolved = resolveCardStatus({
    context: card,
    status: Option.flatMap(primary, ({ output }) => output),
    agreement: Option.none(),
    verdict: Option.none(),
    nowMs,
    closingReplies,
  });

  return {
    id: row.id,
    label: plan.label,
    logged: {
      promptVersion: row.promptVersion,
      outcome: row.outcome,
      statusId: row.output?.statusId ?? null,
      serviceTier: row.input.serviceTier ?? null,
    },
    answer: modelCallOf(primary),
    model: Option.getOrNull(
      Option.flatMap(
        Option.flatMap(primary, ({ last }) => last),
        (output) => readingOf(statusSet, output),
      ),
    ),
    final: Option.match(resolved.change, {
      onNone: (): StatusReading => ({
        phase: state.phase,
        waitingOn: state.waitingOn,
        waitingOnRoom: state.waitingOnRoom,
      }),
      onSome: (change): StatusReading => ({
        phase: change.to,
        waitingOn: change.waitingOn,
        waitingOnRoom: isRoomWait(change),
      }),
    }),
    changed: Option.isSome(resolved.change),
  } satisfies StatusReplayResult;
});
