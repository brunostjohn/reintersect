import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Exit, Layer, Predicate } from "effect";
import { CreateLive, runCreate } from "./cli";
import { CANCELLED_EXIT_CODE } from "./failures";

runCreate.pipe(Effect.provide(CreateLive.pipe(Layer.provideMerge(NodeContext.layer))), (program) =>
  NodeRuntime.runMain(program, {
    disableErrorReporting: true,
    teardown: (exit, onExit) =>
      Exit.match(exit, {
        onFailure: (cause) => onExit(Cause.isInterruptedOnly(cause) ? CANCELLED_EXIT_CODE : 1),
        onSuccess: (code) => onExit(Predicate.isNumber(code) ? code : 0),
      }),
  }),
);
