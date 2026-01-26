import { extract, type MaybeGetter } from "runed";
import * as Atom from "@effect-atom/atom/Atom";
import { registryContext } from "$lib/registry";
import { mountAtom } from "./mountAtom.svelte";

export const useAtomRefresh = <A>(atom: MaybeGetter<Atom.Atom<A>>) => {
  const { registry } = registryContext.get();
  const _mount = mountAtom(atom, registry);

  return () => {
    registry.refresh(extract(atom));
  };
};
