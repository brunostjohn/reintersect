import type { JevThresholds } from "#circleChat/proactive/types";
import type { AmbientJevAnswers, AmbientLook, AmbientSignal } from "./types.ts";
import { Array, Match, Option, Order, pipe } from "effect";
import { AMBIENT_SIGNAL_PRECEDENCE } from "./questions.ts";
import { AmbientCheck } from "./types.ts";

export const strongestSignal = (answers: AmbientJevAnswers) => {
  const signal = Array.max(
    AMBIENT_SIGNAL_PRECEDENCE,
    Order.mapInput(Order.number, (candidate: AmbientSignal) => answers[candidate]),
  );

  return { signal, score: answers[signal] };
};

export const acceptsAmbient = (
  answers: AmbientJevAnswers,
  { look, handledMax, socialMax }: JevThresholds,
) =>
  strongestSignal(answers).score >= look &&
  answers.handled <= handledMax &&
  answers.social <= socialMax;

export const actFor = (signal: AmbientSignal) =>
  Match.value(signal).pipe(
    Match.whenOr("ask", "to_agent", () => "ask" as const),
    Match.when("revisit", () => "revisit" as const),
    Match.when("incident", () => "incident" as const),
    Match.exhaustive,
  );

const bestFirst = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ score }: AmbientLook) => score)),
  Order.reverse(
    Order.mapInput(Order.number, ({ conversation }: AmbientLook) => conversation.anchor.atMs),
  ),
);

const lookOf = (thresholds: JevThresholds) =>
  AmbientCheck.$match({
    Answered: ({ conversation, verdict }) =>
      Option.map(
        Option.liftPredicate(verdict.answers, (answers) => acceptsAmbient(answers, thresholds)),
        (answers): AmbientLook => {
          const { signal, score } = strongestSignal(answers);

          return { conversation, signal, score, act: actFor(signal) };
        },
      ),
    Failed: () => Option.none<AmbientLook>(),
  });

export interface PickLookOptions {
  readonly checks: ReadonlyArray<AmbientCheck>;
  readonly thresholds: JevThresholds;
}

export const pickLook = ({ checks, thresholds }: PickLookOptions) =>
  pipe(Array.filterMap(checks, lookOf(thresholds)), Array.sort(bestFirst), Array.head);
