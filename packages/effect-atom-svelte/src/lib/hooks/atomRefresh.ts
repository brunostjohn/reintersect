import type * as Atom from "@effect-atom/atom/Atom";
import { extract, type MaybeGetter } from "runed";
import { mountAtom } from "#lib/hooks/mountAtom.svelte.js";
import { registryContext } from "#lib/registry/index.js";

export const useAtomRefresh = <A>(atom: MaybeGetter<Atom.Atom<A>>) => {
  const { registry } = registryContext.get();
  const _mount = mountAtom(atom, registry);

  return () => {
    registry.refresh(extract(atom));
  };
};
