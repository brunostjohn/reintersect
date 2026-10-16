import type { Palette, TaskView } from "@reintersect/sdk/internal/cli-kit";
import type { CreateOutputShape, PrompterShape } from "./types";
import { Message } from "@reintersect/sdk/internal/cli-kit";
import { Array, Effect, Option, Ref } from "effect";
import { inkKit } from "./ink";
import { ConfirmQuestion, SelectQuestion, TextQuestion } from "./prompts";
import { Intro, NextStepsView, TaskList } from "./screens";

const patchTask = (id: string, change: Partial<TaskView>) => (tasks: ReadonlyArray<TaskView>) =>
  Array.map(tasks, (task) => (task.id === id ? { ...task, ...change } : task));

const ASK = { replacesLast: false } as const;

export const inkPrompter = (palette: Palette): PrompterShape => {
  const ink = inkKit(palette);

  return {
    text: (prompt) =>
      ink.askInk<string>((answer) => <TextQuestion prompt={prompt} onAnswer={answer} />, {
        replacesLast: Option.isSome(prompt.error),
      }),
    select: (prompt) =>
      ink.askInk((answer) => <SelectQuestion prompt={prompt} onAnswer={answer} />, ASK),
    confirm: (prompt) =>
      ink.askInk<boolean>((answer) => <ConfirmQuestion prompt={prompt} onAnswer={answer} />, ASK),
    session: ink.withQuestionSession,
  };
};

export const inkOutput = (palette: Palette): CreateOutputShape => {
  const ink = inkKit(palette);

  return {
    intro: (version) => ink.renderOnce(<Intro version={version} />),
    tasks: (specs, run) =>
      Effect.scoped(
        Effect.gen(function* () {
          const initial = Array.map(specs, (spec): TaskView => ({ ...spec, state: "pending" }));
          const tasks = yield* Ref.make(initial);

          const { rerender } = yield* ink.mountInk(<TaskList tasks={initial} />);
          const update = (id: string, change: Partial<TaskView>) =>
            Ref.updateAndGet(tasks, patchTask(id, change)).pipe(
              Effect.flatMap((next) => rerender(<TaskList tasks={next} />)),
            );

          return yield* run({
            run: (id, effect) =>
              update(id, { state: "running" }).pipe(
                Effect.zipRight(effect),
                Effect.tap(() => update(id, { state: "done" })),
                Effect.tapErrorCause(() => update(id, { state: "failed" })),
              ),
            skip: (id, detail) => update(id, { state: "skipped", detail }),
          });
        }),
      ),
    nextSteps: (steps) => ink.renderOnce(<NextStepsView {...steps} />),
    note: (text) => ink.renderOnce(<Message text={text} tone="info" />),
    failure: (text) => ink.renderOnce(<Message text={text} tone="error" />),
  };
};
