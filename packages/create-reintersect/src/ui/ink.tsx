import type { Palette } from "@reintersect/sdk/internal/cli-kit";
import type { ReactNode } from "react";
import { Themed } from "@reintersect/sdk/internal/cli-kit";
import { Array, Deferred, Effect, Exit, FiberRef, Option, Ref } from "effect";
import { Box, type Instance, render } from "ink";
import { CreatePromptCancelledError } from "#errors";

const RENDER_OPTIONS = { exitOnCtrlC: true } as const;

interface AskedQuestion {
  readonly key: string;
  readonly view: ReactNode;
}

export interface AskOptions {
  readonly replacesLast: boolean;
}

export type QuestionView<A> = (answer: (value: A) => void) => ReactNode;

export interface QuestionSession {
  readonly ask: <A>(
    view: QuestionView<A>,
    options: AskOptions,
  ) => Effect.Effect<A, CreatePromptCancelledError>;
}

const CurrentSession = FiberRef.unsafeMake(Option.none<QuestionSession>());

const unmount = (instance: Instance) =>
  Effect.tryPromise(async () => {
    await instance.waitUntilRenderFlush();
    instance.unmount();
    await instance.waitUntilExit();
  }).pipe(Effect.ignore);

const Questions = ({ asked }: { readonly asked: ReadonlyArray<AskedQuestion> }) => (
  <Box flexDirection="column">
    {asked.map(({ key, view }) => (
      <Box key={key}>{view}</Box>
    ))}
  </Box>
);

export const inkKit = (palette: Palette) => {
  const themed = (node: ReactNode) => <Themed palette={palette}>{node}</Themed>;
  const mountInk = (node: ReactNode) =>
    Effect.acquireRelease(
      Effect.sync(() => render(themed(node), RENDER_OPTIONS)),
      unmount,
    ).pipe(
      Effect.map((instance) => ({
        instance,
        rerender: (next: ReactNode) => Effect.sync(() => instance.rerender(themed(next))),
      })),
    );
  const openSession = Effect.gen(function* () {
    const { instance, rerender } = yield* mountInk(<Questions asked={[]} />);
    const asked = yield* Ref.make<ReadonlyArray<AskedQuestion>>([]);
    const ids = yield* Ref.make(0);

    const exited = Effect.promise(() => instance.waitUntilExit()).pipe(
      Effect.zipRight(Effect.fail(new CreatePromptCancelledError())),
    );

    return {
      ask: <A,>(view: QuestionView<A>, { replacesLast }: AskOptions) =>
        Effect.gen(function* () {
          const answer = yield* Deferred.make<A>();
          const id = yield* Ref.updateAndGet(ids, (count) => count + 1);

          const next = yield* Ref.updateAndGet(asked, (questions) =>
            Array.append(replacesLast ? Array.dropRight(questions, 1) : questions, {
              key: `question-${id}`,
              view: view((value) => Deferred.unsafeDone(answer, Exit.succeed(value))),
            }),
          );

          yield* rerender(<Questions asked={next} />);

          return yield* Deferred.await(answer).pipe(Effect.raceFirst(exited));
        }),
    } satisfies QuestionSession;
  });

  return {
    renderOnce: (node: ReactNode) => Effect.scoped(Effect.asVoid(mountInk(node))),
    mountInk,
    withQuestionSession: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.scoped(
        Effect.flatMap(openSession, (session) =>
          Effect.locally(effect, CurrentSession, Option.some(session)),
        ),
      ),
    askInk: <A,>(view: QuestionView<A>, options: AskOptions) =>
      Effect.flatMap(
        FiberRef.get(CurrentSession),
        Option.match({
          onSome: (session) => session.ask(view, options),
          onNone: () =>
            Effect.scoped(Effect.flatMap(openSession, (session) => session.ask(view, options))),
        }),
      ),
  };
};
