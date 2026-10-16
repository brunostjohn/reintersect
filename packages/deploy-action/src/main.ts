import { setFailed } from "@actions/core";
import { FetchHttpClient } from "@effect/platform";
import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Layer } from "effect";
import { ReintersectCliLive } from "./cli";
import { runDeployAction } from "./run";
import { ActionToolkitLive, IssueCommentsLive } from "./toolkitLive";

const ActionLive = Layer.mergeAll(
  ReintersectCliLive,
  IssueCommentsLive,
  FetchHttpClient.layer,
).pipe(Layer.provideMerge(ActionToolkitLive), Layer.provideMerge(NodeContext.layer));

runDeployAction.pipe(
  Effect.provide(ActionLive),
  Effect.catchAllCause((cause) => Effect.sync(() => setFailed(Cause.pretty(cause)))),
  NodeRuntime.runMain,
);
