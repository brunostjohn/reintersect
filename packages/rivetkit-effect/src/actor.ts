/* eslint-disable @typescript-eslint/no-explicit-any */

import type { YieldWrap } from "effect/Utils";
import type { ActorContext, AnyDatabaseProvider } from "rivetkit";
import { Context, Effect } from "effect";

interface SaveStateOptions {
  /**
   * Forces the state to be saved immediately. This function will return when the state has saved successfully.
   */
  immediate?: boolean;
  /** Bypass ready check for stopping. */
  allowStoppingState?: boolean;
  /**
   * Maximum time in milliseconds to wait before forcing a save.
   *
   * If a save is already scheduled to occur later than this deadline, it will be rescheduled earlier.
   */
  maxWait?: number;
}

export const ActorContextTag =
  Context.GenericTag<ActorContext<any, any, any, any, any, any>>("ActorContext");

export const context = <TState, TConnParams, TConnState, TVars, TInput>(): Effect.Effect<
  ActorContext<TState, TConnParams, TConnState, TVars, TInput, AnyDatabaseProvider>,
  never,
  typeof ActorContextTag
> => ActorContextTag as any;

export const state = <TState>(c: { readonly state: TState }) => Effect.succeed(c.state);

export const updateState = <TState>(c: { readonly state: TState }, f: (state: TState) => void) =>
  Effect.sync(() => f(c.state));

export const vars = <TVars>(c: { readonly vars: TVars }) => Effect.succeed(c.vars);

export const updateVars = <TVars>(c: { readonly vars: TVars }, f: (vars: TVars) => void) =>
  Effect.sync(() => f(c.vars));

export const broadcast = <Args extends Array<unknown> = unknown[]>(
  c: { broadcast: (name: string, ...args: Args) => void },
  name: string,
  ...args: Args
) => Effect.sync(() => c.broadcast(name, ...args));

export const getLog = <TLog>(c: { readonly log: TLog }) => Effect.succeed(c.log);

export const getActorId = (c: { readonly actorId: string }) => Effect.succeed(c.actorId);

export const getName = (c: { readonly name: string }) => Effect.succeed(c.name);

export const getKey = <TKey>(c: { readonly key: TKey }) => Effect.succeed(c.key);

export const getRegion = (c: { readonly region: string }) => Effect.succeed(c.region);

export const getSchedule = <TSchedule>(c: { readonly schedule: TSchedule }) =>
  Effect.succeed(c.schedule);

export const getConns = <TConns>(c: { readonly conns: TConns }) => Effect.succeed(c.conns);

export const getClient = <TClient>(c: { client: () => TClient }) => Effect.succeed(c.client());

export const getDb = <TDb>(c: { readonly db: TDb }) => Effect.succeed(c.db);

export const getKv = <TKv>(c: { readonly kv: TKv }) => Effect.succeed(c.kv);

export const getQueue = (c: object) => Effect.succeed((c as any).queue);

export const saveState = (
  c: { saveState: (opts: SaveStateOptions) => Promise<void> },
  opts: SaveStateOptions,
) => Effect.promise(() => c.saveState(opts));

export const waitUntil = <A, E>(
  c: { waitUntil: (promise: Promise<void>) => void },
  effect: Effect.Effect<A, E, never>,
) =>
  Effect.sync(() => {
    c.waitUntil(Effect.runPromise(effect).then(() => {}));
  });

export const getAbortSignal = (c: { readonly abortSignal: AbortSignal }) =>
  Effect.succeed(c.abortSignal);

export const sleep = (c: { sleep: () => void }) => Effect.sync(() => c.sleep());

export const destroy = (c: { destroy: () => void }) => Effect.sync(() => c.destroy());

export function effect<
  TState,
  TConnParams,
  TConnState,
  TVars,
  TInput,
  TDatabase extends AnyDatabaseProvider = AnyDatabaseProvider,
  AEff = void,
>(
  genFn: (
    c: ActorContext<TState, TConnParams, TConnState, TVars, TInput, TDatabase>,
  ) => Generator<YieldWrap<Effect.Effect<any, any, any>>, AEff, never>,
): (c: ActorContext<TState, TConnParams, TConnState, TVars, TInput, TDatabase>) => Promise<AEff> {
  return (c) => {
    const gen = genFn(c);
    const eff = Effect.gen<YieldWrap<Effect.Effect<any, any, any>>, AEff>(() => gen);

    const withContext = Effect.provideService(eff, ActorContextTag, c) as Effect.Effect<
      AEff,
      any,
      never
    >;

    const effectPromise = Effect.runPromise(withContext);
    c.waitUntil(effectPromise.then(() => {}));

    return effectPromise;
  };
}
