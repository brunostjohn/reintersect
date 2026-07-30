import type * as Atom from "@effect-atom/atom/Atom";
import type * as Registry from "@effect-atom/atom/Registry";
import type { AtomStore } from "#lib/hooks/storeRegistry.js";
import { extract, type MaybeGetter } from "runed";
import { createSubscriber } from "svelte/reactivity";
import { makeStore } from "#lib/hooks/makeStore.js";

export class UseStoreStore<A> {
  #atom: Atom.Atom<A>;
  #registry: Registry.Registry;
  #store: AtomStore<A>;
  #subscribe: () => void;

  constructor(registry: Registry.Registry, atom: MaybeGetter<Atom.Atom<A>>) {
    this.#atom = $derived(extract(atom));
    this.#registry = registry;
    this.#store = $derived(makeStore(this.#registry, this.#atom));
    this.#subscribe = $derived(
      createSubscriber((update) => {
        const off = this.#store.subscribe(update);

        return () => off();
      }),
    );
  }

  get current() {
    this.#subscribe();

    return this.#store.snapshot();
  }

  subscribe(f: (arg: A) => void) {
    return this.#store.subscribe(() => f(this.#store.snapshot()));
  }
}

export const useStore = <A>(
  registry: Registry.Registry,
  atom: MaybeGetter<Atom.Atom<A>>,
): UseStoreStore<A> => new UseStoreStore(registry, atom);
