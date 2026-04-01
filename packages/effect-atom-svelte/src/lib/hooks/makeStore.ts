import type * as Registry from "@effect-atom/atom/Registry";
import * as Atom from "@effect-atom/atom/Atom";
import { type AtomStore, storeRegistry } from "./storeRegistry";

export const makeStore = <A>(registry: Registry.Registry, atom: Atom.Atom<A>): AtomStore<A> => {
  let stores = storeRegistry.get(registry);
  if (stores === undefined) {
    stores = new WeakMap();
    storeRegistry.set(registry, stores);
  }
  const store = stores.get(atom);
  if (store !== undefined) {
    return store;
  }
  const newStore: AtomStore<A> = {
    subscribe(f) {
      return registry.subscribe(atom, f);
    },
    snapshot() {
      return registry.get(atom);
    },
    getServerSnapshot() {
      return Atom.getServerValue(atom, registry);
    },
  };
  stores.set(atom, newStore);
  return newStore;
};
