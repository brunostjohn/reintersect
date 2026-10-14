import type { FollowUpActivity, MoveRequestActivity, PromiseActivity } from "#notifications/types";
import { Context, type Effect, type Option } from "effect";

export class PromiseActivitySource extends Context.Tag(
  "@reintersect/background-jobs/PromiseActivitySource",
)<
  PromiseActivitySource,
  { readonly load: (promiseId: string) => Effect.Effect<Option.Option<PromiseActivity>> }
>() {}

export class MoveRequestActivitySource extends Context.Tag(
  "@reintersect/background-jobs/MoveRequestActivitySource",
)<
  MoveRequestActivitySource,
  {
    readonly load: (moveRequestId: string) => Effect.Effect<Option.Option<MoveRequestActivity>>;
  }
>() {}

export class FollowUpActivitySource extends Context.Tag(
  "@reintersect/background-jobs/FollowUpActivitySource",
)<
  FollowUpActivitySource,
  { readonly load: (followUpId: string) => Effect.Effect<Option.Option<FollowUpActivity>> }
>() {}
