import type * as Atom from "@effect-atom/atom/Atom";
import type * as Result from "@effect-atom/atom/Result";
import type { Exit } from "effect";
import type { MaybeGetter } from "runed";
import { mountAtom } from "#lib/hooks/mountAtom.svelte.js";
import { setAtom } from "#lib/hooks/setAtom.js";
import { type UseStoreStore, useStore } from "#lib/hooks/useStore.svelte.js";
import { registryContext } from "#lib/registry/context.js";

export const useAtom = <R, W, const Mode extends "value" | "promise" | "promiseExit" = never>(
  atom: MaybeGetter<Atom.Writable<R, W>>,
  options?: MaybeGetter<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    readonly mode?: ([R] extends [Result.Result<any, any>] ? Mode : "value") | undefined;
  }>,
): readonly [
  value: UseStoreStore<R>,
  write: "promise" extends Mode
    ? (value: W) => Promise<Result.Result.Success<R>>
    : "promiseExit" extends Mode
      ? (value: W) => Promise<Exit.Exit<Result.Result.Success<R>, Result.Result.Failure<R>>>
      : (value: W | ((value: R) => W)) => void,
] => {
  const { registry } = registryContext.get();
  const _mount = mountAtom<R>(atom, registry);
  const _set = setAtom<R, W, Mode>(registry, atom, options);

  return [useStore<R>(registry, atom), _set];
};
