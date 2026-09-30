import { Context } from "effect";

export class WorkerEnv extends Context.Tag("RsvpMailWorker/WorkerEnv")<
  WorkerEnv,
  CloudflareBindings
>() {}
