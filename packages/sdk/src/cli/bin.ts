import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Exit, Layer, Predicate } from "effect";
import { CliLive, runCli } from "./main";

runCli.pipe(Effect.provide(CliLive.pipe(Layer.provideMerge(NodeContext.layer))), (program) =>
  NodeRuntime.runMain(program, {
    disableErrorReporting: true,
    teardown: (exit, onExit) =>
      Exit.match(exit, {
        onFailure: (cause) => onExit(Cause.isInterruptedOnly(cause) ? 0 : 1),
        onSuccess: (code) => onExit(Predicate.isNumber(code) ? code : 0),
      }),
  }),
);
