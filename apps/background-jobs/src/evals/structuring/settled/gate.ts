import type { ChatMessage, SettledOutput } from "@reintersect/chat-structuring/contract";
import type {
  AgreementStateOptions,
  SettledAsk,
  TimedReaction,
} from "@reintersect/chat-structuring/status";
import type { SettledExample } from "#evals/structuring/settled/examples";
import { actOver, settledAsk } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { settledProblems } from "#circleChat/cards/gates";
import { settledVerdict } from "#circleChat/cards/inference";
import {
  nonEmptyMessages,
  reactionsAtMessageTime,
} from "#evals/structuring/cardTasks/conversation";
import { MESSAGE_WINDOW } from "#evals/structuring/frontier/call";
import { askTargetOf } from "#evals/structuring/frontier/jev";

export interface SettledCase {
  readonly example: SettledExample;
  readonly window: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly agreementState: AgreementStateOptions;
  readonly reactions: ReadonlyArray<TimedReaction>;
  readonly ask: Option.Option<SettledAsk>;
}

export const settledCaseOf = (example: SettledExample): SettledCase => {
  const window = Option.getOrElse(
    nonEmptyMessages(Array.takeRight(example.messages, MESSAGE_WINDOW)),
    () => example.messages,
  );
  const agreementState: AgreementStateOptions = {
    acted: actOver(window),
    state: {
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAtMs: Date.parse(Array.headNonEmpty(window).createdAt) - 1,
      agreedMessageId: null,
      agreedAtMs: null,
    },
    cleared: Option.none(),
  };
  const reactions = reactionsAtMessageTime(window);

  return {
    example,
    window,
    agreementState,
    reactions,
    ask: settledAsk({
      ...agreementState,
      reactions,
      lastAsk: Option.none(),
      nowMs: Date.parse(Array.lastNonEmpty(window).createdAt),
    }),
  };
};

export const askTarget = ({ agreementState, ask }: SettledCase) =>
  Option.flatMap(ask, (asked) => askTargetOf(agreementState.acted, asked));

export const anchoredAgreement = (
  { window, agreementState, ask }: SettledCase,
  value: SettledOutput,
) =>
  settledVerdict({
    ...agreementState,
    messages: window,
    settled: Option.map(ask, (asked) => ({
      ask: asked,
      output: Option.liftPredicate(
        value,
        (answer) => settledProblems({ messages: window, ask: asked })(answer).length === 0,
      ),
    })),
  }).agreement;
