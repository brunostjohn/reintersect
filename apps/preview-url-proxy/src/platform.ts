import { Context } from "effect";

/** @effect-leakable-service */
export class WorkerEnv extends Context.Tag("PreviewProxy/WorkerEnv")<
  WorkerEnv,
  CloudflareBindings
>() {}

export class ExecutionCtx extends Context.Tag("PreviewProxy/ExecutionCtx")<
  ExecutionCtx,
  ExecutionContext
>() {}
