import type { TaskSpec } from "@reintersect/sdk/internal/cli-kit";
import type { CreateOutputShape } from "./types";
import { Array, Console, Effect, HashMap, Option } from "effect";

export const plainOutput: CreateOutputShape = {
  intro: (version) => Console.log(`create-reintersect ${version}`),
  tasks: (specs, run) => {
    const byId = HashMap.fromIterable(Array.map(specs, (spec) => [spec.id, spec] as const));
    const textOf = (id: string, pick: (spec: TaskSpec) => string) =>
      Option.match(HashMap.get(byId, id), { onNone: () => id, onSome: pick });

    return run({
      run: (id, effect) =>
        Console.log(`${textOf(id, ({ running }) => running)}…`).pipe(
          Effect.zipRight(effect),
          Effect.tap(() => Console.log(`✔ ${textOf(id, ({ done }) => done)}`)),
          Effect.tapErrorCause(() => Console.error(`✖ ${textOf(id, ({ label }) => label)}`)),
        ),
      skip: (id, detail) => Console.log(`- ${textOf(id, ({ label }) => label)}: ${detail}`),
    });
  },
  nextSteps: ({ directory, commands, notes }) =>
    Effect.forEach(
      [
        "",
        `Your app is ready in ${directory}. Next:`,
        "",
        ...Array.map(commands, (command) => `  ${command}`),
        "",
        ...notes,
      ],
      (line) => Console.log(line),
      { discard: true },
    ),
  note: (text) => Console.log(text),
  failure: (text) => Console.error(text),
};
