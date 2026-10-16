import { stderr, stdout } from "node:process";
import { Array, Effect } from "effect";

const STDOUT_CONSOLE_METHODS = ["log", "info", "debug"] as const;

const { console: globalConsole } = globalThis;

export const redirectStdoutToStderr = Effect.acquireRelease(
  Effect.sync(() => {
    const { write } = stdout;
    const methods = Array.map(
      STDOUT_CONSOLE_METHODS,
      (method) => [method, globalConsole[method]] as const,
    );

    stdout.write = stderr.write.bind(stderr);
    Array.forEach(STDOUT_CONSOLE_METHODS, (method) => {
      globalConsole[method] = (...data: ReadonlyArray<unknown>) => globalConsole.error(...data);
    });

    return { write, methods };
  }),
  ({ write, methods }) =>
    Effect.sync(() => {
      stdout.write = write;
      Array.forEach(methods, ([method, original]) => {
        globalConsole[method] = original;
      });
    }),
).pipe(Effect.asVoid);
