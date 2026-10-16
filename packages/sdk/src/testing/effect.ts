import type { RoutableApp } from "#app/appChecks";
import type { AnyApp } from "#app/appTypes";
import type { ReintersectTestHostApi } from "./hostTypes";
import type { TestHostOptions } from "./types";
import { Context, Effect, Layer, Option } from "effect";
import { makeEngine } from "./engine";
import { makeHostState } from "./state";

export type { CheckTreeOptions } from "./check";
export type { TestViewerOptions } from "./defaults";
export type * from "./hostTypes";
export type * from "./invocationTypes";
export type * from "./promiseHostTypes";
export type * from "./pushTypes";
export type { AudienceContext, ButtonConfirm, ButtonInfo } from "./tree";
export type * from "./types";
export { checkTree, expectTreeEffect as expectTree } from "./check";
export { TEST_SIGNING_SECRET, testViewer } from "./defaults";
export * from "./errors";
export { TREE_LIMITS } from "./structure";
export { buttonOf, buttonsOf, findNodes, textOf, treeFor } from "./tree";

const appServices = (app: AnyApp) =>
  Option.match(Option.fromNullable(app["~spec"].services), {
    onNone: () => Effect.succeed(Context.empty()),
    onSome: (services) => Effect.orDie(Layer.build(services)),
  });

const hostState = <A extends AnyApp>(app: A, options: TestHostOptions) =>
  Effect.gen(function* () {
    const required = yield* Effect.context<A["~services"]>();
    const provided = yield* appServices(app);

    return yield* makeHostState({
      spec: app["~spec"],
      options,
      withServices: (effect) => effect.pipe(Effect.provide(provided), Effect.provide(required)),
    });
  });

export const makeTestHost = <A extends AnyApp>(
  app: A & RoutableApp<A>,
  options: TestHostOptions = {},
) => Effect.map(hostState<A>(app, options), (state) => makeEngine<A>(state, state.actor));

export class ReintersectTestHost extends Context.Tag("@reintersect/sdk/ReintersectTestHost")<
  ReintersectTestHost,
  ReintersectTestHostApi
>() {
  static readonly layer = <A extends AnyApp>(
    app: A & RoutableApp<A>,
    options: TestHostOptions = {},
  ): Layer.Layer<ReintersectTestHost, never, A["~services"]> =>
    Layer.scoped(
      ReintersectTestHost,
      Effect.map(hostState<A>(app, options), (state) => makeEngine(state, state.actor)),
    );
}
