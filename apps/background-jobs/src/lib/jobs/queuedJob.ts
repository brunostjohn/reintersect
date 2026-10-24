import { Context } from "effect";

export interface CurrentQueuedJobValue {
  readonly id: string;
}

export class CurrentQueuedJob extends Context.Tag("@reintersect/background-jobs/CurrentQueuedJob")<
  CurrentQueuedJob,
  CurrentQueuedJobValue
>() {}
