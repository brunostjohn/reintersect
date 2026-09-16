import { Context } from "effect";

export class WorkerEnv extends Context.Tag("PreviewProxy/WorkerEnv")<
  WorkerEnv,
  CloudflareBindings
>() {}

export class ExecutionCtx extends Context.Tag("PreviewProxy/ExecutionCtx")<
  ExecutionCtx,
  ExecutionContext
>() {}
