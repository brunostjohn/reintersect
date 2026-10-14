import { Cause, Console, Effect, Exit } from "effect";
import { runChatReplay } from "#circleChat/replay/run";
import { ReintersectRuntime } from "#effects";

const exit = await runChatReplay(process.argv.slice(2)).pipe(
  Effect.tapErrorCause((cause) => Console.error(Cause.pretty(cause))),
  ReintersectRuntime.runPromiseExit,
);

await Effect.promise(() => ReintersectRuntime.dispose()).pipe(
  Effect.timeoutOption("5 seconds"),
  Effect.runPromise,
);

process.exit(Exit.isSuccess(exit) ? 0 : 1);
