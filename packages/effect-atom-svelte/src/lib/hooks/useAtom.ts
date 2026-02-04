import { registryContext } from "$lib/registry/context";
import { type MaybeGetter } from "runed";
import { mountAtom } from "./mountAtom.svelte";
import { setAtom } from "./setAtom";
import * as Atom from "@effect-atom/atom/Atom";
import * as Result from "@effect-atom/atom/Result";
import { Exit } from "effect";
import { useStore, type UseStoreStore } from "./useStore.svelte";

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
