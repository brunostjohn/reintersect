import type * as Atom from "@effect-atom/atom/Atom";
import type * as Registry from "@effect-atom/atom/Registry";
import { extract, type MaybeGetter } from "runed";
import { registryContext } from "#lib/registry/index.js";

export class MountAtomStore<A> {
  #atom: Atom.Atom<A>;

  constructor(atom: MaybeGetter<Atom.Atom<A>>, registry: Registry.Registry) {
    this.#atom = $derived(extract(atom));

    $effect(() => {
      const off = registry.mount(this.#atom);

      return () => off();
    });
  }
}

export const mountAtom = <A>(
  atom: MaybeGetter<Atom.Atom<A>>,
  registry: Registry.Registry,
): MountAtomStore<A> => new MountAtomStore(atom, registry);

export const useAtomMount = <A>(atom: MaybeGetter<Atom.Atom<A>>): MountAtomStore<A> => {
  const { registry } = registryContext.get();

  return mountAtom(atom, registry);
};
