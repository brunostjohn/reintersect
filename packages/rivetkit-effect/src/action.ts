/* eslint-disable @typescript-eslint/no-explicit-any */

import type { YieldWrap } from "effect/Utils";
import { Effect } from "effect";
import { ActorContextTag } from "#actor";

export * from "#actor";

export const getConn = <TConn>(c: { readonly conn: TConn }) => Effect.succeed(c.conn);

export function effect<TContext extends object, AEff = void, Args extends unknown[] = []>(
  genFn: (
    c: TContext,
    ...args: Args
  ) => Generator<YieldWrap<Effect.Effect<any, any, any>>, AEff, never>,
): (c: TContext, ...args: Args) => Promise<AEff> {
  return (c, ...args) => {
    const gen = genFn(c, ...args);
    const eff = Effect.gen<YieldWrap<Effect.Effect<any, any, any>>, AEff>(() => gen);

    const withContext = Effect.provideService(eff, ActorContextTag, c as any) as Effect.Effect<
      AEff,
      any,
      never
    >;

    return Effect.runPromise(withContext);
  };
}
