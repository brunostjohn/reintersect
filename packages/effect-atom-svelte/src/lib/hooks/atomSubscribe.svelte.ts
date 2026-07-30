import type * as Atom from "@effect-atom/atom/Atom";
import { extract, type MaybeGetter } from "runed";
import { registryContext } from "#lib/registry/context.js";

export const useAtomSubscribe = <A>(
  atom: MaybeGetter<Atom.Atom<A>>,
  f: MaybeGetter<(_: A) => void>,
  options?: MaybeGetter<{ readonly immediate?: boolean }>,
) => {
  const { registry } = registryContext.get();

  $effect(() => {
    const immediate = extract(options)?.immediate ?? false;
    const off = registry.subscribe(extract(atom), extract(f), { immediate: immediate });

    return () => off();
  });
};
