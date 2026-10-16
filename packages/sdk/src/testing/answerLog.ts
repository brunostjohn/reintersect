import type { AnswerLog, AnswerMatcher, InvocationOutcomeAnswer } from "./invocationTypes";
import type { HostState, Session } from "./state";
import { Array, Clock, Effect, HashMap, Match, Option, Ref } from "effect";
import { ReintersectTestProgressionError } from "./errors";

const emptyLog = (now: number): AnswerLog => ({
  answers: [],
  final: false,
  invokedAt: now,
  acceptedAt: now,
});

export const logOf = (state: HostState, interactionToken: string) =>
  Effect.map(Ref.get(state.answers), (logs) =>
    Option.getOrElse(HashMap.get(logs, interactionToken), () => emptyLog(0)),
  );

export const openInvocation = (session: Session, interactionToken: string) =>
  Effect.flatMap(Clock.currentTimeMillis, (now) =>
    Ref.update(session.state.answers, HashMap.set(interactionToken, emptyLog(now))),
  );

export interface RecordAnswerOptions {
  readonly interactionToken: string;
  readonly answer: InvocationOutcomeAnswer;
  readonly final: boolean;
}

export const recordAnswer = Effect.fn("ReintersectTest.recordAnswer")(function* (
  session: Session,
  { answer, final, interactionToken }: RecordAnswerOptions,
) {
  const now = yield* Clock.currentTimeMillis;
  const log = yield* logOf(session.state, interactionToken);
  const next: AnswerLog = {
    ...log,
    answers: Array.append(log.answers, answer),
    final,
    acceptedAt: now,
  };

  yield* Ref.update(session.state.answers, HashMap.set(interactionToken, next));
});

export const recordFirstAnswer = (
  session: Session,
  interactionToken: string,
  answer: InvocationOutcomeAnswer,
) =>
  Effect.flatMap(logOf(session.state, interactionToken), (log) => {
    const next: AnswerLog = { ...log, answers: Array.prepend(log.answers, answer) };

    return Ref.update(session.state.answers, HashMap.set(interactionToken, next));
  });

const matchedInOrder = (
  answers: ReadonlyArray<InvocationOutcomeAnswer>,
  steps: ReadonlyArray<AnswerMatcher>,
) =>
  Array.reduce(answers, 0, (matched, answer) =>
    Option.exists(Array.get(steps, matched), (step) => step(answer)) ? matched + 1 : matched,
  );

const stepName = (steps: ReadonlyArray<AnswerMatcher>, index: number) =>
  Option.match(
    Option.filter(Array.get(steps, index), ({ name }) => name.length > 0),
    {
      onNone: () => `step ${index + 1} of ${steps.length}`,
      onSome: ({ name }) => `step ${index + 1} of ${steps.length} (${name})`,
    },
  );

interface MissingStepOptions {
  readonly steps: ReadonlyArray<AnswerMatcher>;
  readonly matched: number;
  readonly answers: number;
}

const missingStep = ({ steps, matched }: MissingStepOptions) =>
  Match.value(matched).pipe(
    Match.when(0, () => `No answer matched ${stepName(steps, 0)}`),
    Match.when(1, () => `Step 1 matched, but no later answer matched ${stepName(steps, 1)}`),
    Match.orElse(
      () =>
        `Steps 1 to ${matched} matched, but no later answer matched ${stepName(steps, matched)}`,
    ),
  );

const missingStepMessage = (options: MissingStepOptions) =>
  `${missingStep(options)}. Saw ${options.answers} answers. The SDK sends at most one update every 500ms with the latest value, so coalescing may have skipped that stage.`;

export const expectProgression = (
  state: HostState,
  interactionToken: string,
  steps: ReadonlyArray<AnswerMatcher>,
) =>
  Effect.flatMap(logOf(state, interactionToken), ({ answers, final }) => {
    const matched = matchedInOrder(answers, steps);

    return final && matched === steps.length
      ? Effect.succeed({ answers, final })
      : Effect.fail(
          new ReintersectTestProgressionError({
            message: final
              ? missingStepMessage({ steps, matched, answers: answers.length })
              : `Expected a final answer; saw ${answers.length} answers and no final update.`,
            interactionToken,
            answers: answers.length,
            final,
          }),
        );
  });
