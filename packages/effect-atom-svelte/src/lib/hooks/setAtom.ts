import type * as Atom from "@effect-atom/atom/Atom";
import type * as Result from "@effect-atom/atom/Result";
import * as Registry from "@effect-atom/atom/Registry";
import { Cause, Effect, Exit } from "effect";
import { extract, type MaybeGetter } from "runed";
import { mountAtom } from "#lib/hooks/mountAtom.svelte.js";
import { registryContext } from "#lib/registry/index.js";

export const flattenExit = <A, E>(exit: Exit.Exit<A, E>): A => {
  if (Exit.isSuccess(exit)) return exit.value;
  throw Cause.squash(exit.cause);
};

// the library uses any here. no idea why. will fix.

export const setAtom = <R, W, Mode extends "value" | "promise" | "promiseExit" = never>(
  registry: Registry.Registry,
  atom: MaybeGetter<Atom.Writable<R, W>>,
  options?: MaybeGetter<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    readonly mode?: ([R] extends [Result.Result<any, any>] ? Mode : "value") | undefined;
  }>,
): "promise" extends Mode
  ? (value: W) => Promise<Result.Result.Success<R>>
  : "promiseExit" extends Mode
    ? (value: W) => Promise<Exit.Exit<Result.Result.Success<R>, Result.Result.Failure<R>>>
    : (value: W | ((value: R) => W)) => void => {
  if (extract(options)?.mode === "promise" || extract(options)?.mode === "promiseExit") {
    return ((value: W) => {
      registry.set(extract(atom), value);
      const promise = Effect.runPromiseExit(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        Registry.getResult(registry, extract(atom) as Atom.Atom<Result.Result<any, any>>, {
          suspendOnWaiting: true,
        }),
      );
      return extract(options)?.mode === "promise" ? promise.then(flattenExit) : promise;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any;
  }

  return ((value: W | ((value: R) => W)) => {
    registry.set(
      extract(atom),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      typeof value === "function" ? (value as any)(registry.get(extract(atom))) : value,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
};

export const useAtomSet = <R, W, Mode extends "value" | "promise" | "promiseExit" = never>(
  atom: MaybeGetter<Atom.Writable<R, W>>,
  options?: MaybeGetter<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    readonly mode?: ([R] extends [Result.Result<any, any>] ? Mode : "value") | undefined;
  }>,
): "promise" extends Mode
  ? (value: W) => Promise<Result.Result.Success<R>>
  : "promiseExit" extends Mode
    ? (value: W) => Promise<Exit.Exit<Result.Result.Success<R>, Result.Result.Failure<R>>>
    : (value: W | ((value: R) => W)) => void => {
  const { registry } = registryContext.get();
  const _mount = mountAtom(atom, registry);

  return setAtom(registry, atom, options);
};
