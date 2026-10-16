import type { TestServices } from "effect";
import type { ReadyApp } from "#app/appChecks";
import type { AnyApp } from "#app/appTypes";
import type { CheckTreeOptions } from "./check";
import type { ReintersectTestHostApi } from "./hostTypes";
import type { PromiseTestHost } from "./promiseHostTypes";
import type { HostState } from "./state";
import type { PromiseTestHostOptions, TestViewer } from "./types";
import {
  Cause,
  Clock,
  Effect,
  Either,
  Exit,
  Layer,
  ManagedRuntime,
  Predicate,
  TestClock,
  TestContext,
} from "effect";
import { expectTreeEffect } from "./check";
import { DEFAULT_ACTOR } from "./defaults";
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
export { checkTree } from "./check";
export { TEST_SIGNING_SECRET, testViewer } from "./defaults";
export * from "./errors";
export { TREE_LIMITS } from "./structure";
export { buttonOf, buttonsOf, findNodes, textOf, treeFor } from "./tree";

type HostRuntime = ManagedRuntime.ManagedRuntime<TestServices.TestServices, never>;

type Engine<A extends AnyApp> = ReintersectTestHostApi<A>;

interface HostHandle {
  readonly runtime: HostRuntime;
  readonly state: Promise<HostState>;
}

type FailureConstructor = new (fields: object) => unknown;

const isTaggedFailure = (value: unknown): value is Error & { readonly _tag: string } =>
  value instanceof Error && Predicate.hasProperty(value, "_tag") && Predicate.isString(value._tag);

const detached = (failure: unknown) =>
  isTaggedFailure(failure)
    ? Either.getOrElse(
        Either.try(() => {
          const Failure: FailureConstructor = Object.getPrototypeOf(failure).constructor;

          return new Failure({ ...failure, message: failure.message });
        }),
        () => failure,
      )
    : failure;

const unwrap = <T, E>(exit: Exit.Exit<T, E>) => {
  if (Exit.isFailure(exit)) throw detached(Cause.squash(exit.cause));
  return exit.value;
};

const settled = async <T, E>(runtime: HostRuntime, effect: Effect.Effect<T, E>) =>
  unwrap(await runtime.runPromiseExit(effect));

const promiseHost = <A extends AnyApp>(
  handle: HostHandle,
  actor: TestViewer,
): PromiseTestHost<A> => {
  const run = async <T, E>(use: (engine: Engine<A>) => Effect.Effect<T, E>) =>
    await settled(handle.runtime, use(makeEngine<A>(await handle.state, actor)));

  return {
    actor,
    as: (viewer) => promiseHost<A>(handle, viewer),
    now: () =>
      settled(
        handle.runtime,
        Effect.map(Clock.currentTimeMillis, (now) => new Date(now)),
      ),
    advance: (duration) => settled(handle.runtime, TestClock.adjust(duration)),
    render: (block, props, state) => run((engine) => engine.render(block, props, state)),
    insert: (block, props, options) => run((engine) => engine.insert(block, props, options)),
    act: (block, action, ...rest) => run((engine) => engine.act(block, action, ...rest)),
    press: (block, label, input) => run((engine) => engine.press(block, label, input)),
    vote: (block, input, value) => run((engine) => engine.vote(block, input, value)),
    tallies: (block) => run((engine) => engine.tallies(block)),
    voters: (block, input, value) => run((engine) => engine.voters(block, input, value)),
    view: (block) => run((engine) => engine.view(block)),
    visible: (block) => run((engine) => engine.visible(block)),
    block: (blockId) => run((engine) => engine.block(blockId)),
    reopen: (block) => run((engine) => engine.reopen(block)),
    search: (block, action, query) => run((engine) => engine.search(block, action, query)),
    resolveReference: (url) => run((engine) => engine.resolveReference(url)),
    searchReferences: (kind, query, limit) =>
      run((engine) => engine.searchReferences(kind, query, limit)),
    runMessageAction: (id, message, options) =>
      run((engine) => engine.runMessageAction(id, message, options)),
    runCommand: (name, options, invocation) =>
      run((engine) => engine.runCommand(name, options, invocation)),
    emit: (event, data, options) => run((engine) => engine.emit(event, data, options)),
    answersOf: (interactionToken) => run((engine) => engine.answersOf(interactionToken)),
    expectProgression: (interactionToken, steps) =>
      run((engine) => engine.expectProgression(interactionToken, steps)),
    pushes: () => run((engine) => engine.pushes),
    pushesOf: (operation) => run((engine) => engine.pushesOf(operation)),
    expectPushed: (operation, match) => run((engine) => engine.expectPushed(operation, match)),
    expectTree: (tree, actions) => run((engine) => engine.expectTree(tree, actions)),
    settle: () => run((engine) => engine.settle),
    dispose: () => handle.runtime.dispose(),
  };
};

export function createTestHost<A extends AnyApp>(
  app: A & ReadyApp<A>,
  options: PromiseTestHostOptions = {},
): PromiseTestHost<A> {
  const services = app["~spec"].services ?? Layer.empty;
  const runtime = ManagedRuntime.make(Layer.merge(TestContext.TestContext, Layer.orDie(services)));
  const state = runtime.runPromise(
    TestClock.setTime(options.now ?? new Date()).pipe(
      Effect.zipRight(
        makeHostState({ spec: app["~spec"], options, withServices: (effect) => effect }),
      ),
    ),
  );

  return promiseHost<A>({ runtime, state }, options.actor ?? DEFAULT_ACTOR);
}

export const expectTree = async (tree: unknown, options: CheckTreeOptions = {}) =>
  unwrap(await Effect.runPromiseExit(expectTreeEffect(tree, options)));
