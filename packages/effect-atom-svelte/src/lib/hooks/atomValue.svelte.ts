import type * as Registry from "@effect-atom/atom/Registry";
import * as Atom from "@effect-atom/atom/Atom";
import { extract, type MaybeGetter } from "runed";
import { registryContext } from "#lib/registry/index.js";
import { type UseStoreStore, useStore } from "./useStore.svelte";

export class UseSingleAtomValueStore<A> {
  #atom: Atom.Atom<A>;
  #store: UseStoreStore<A>;
  #registry: Registry.Registry;

  constructor(atom: MaybeGetter<Atom.Atom<A>>) {
    const { registry } = registryContext.get();
    this.#registry = registry;
    this.#atom = $derived(extract(atom));
    this.#store = $derived(useStore(this.#registry, this.#atom));
  }

  get current(): A {
    return this.#store.current;
  }
}

export class UseMappedAtomValueStore<A, B> {
  #atom: Atom.Atom<A>;
  #f: (_: A) => B;
  #atomB: Atom.Atom<B>;
  #store: UseStoreStore<B>;
  #registry: Registry.Registry;

  constructor(atom: MaybeGetter<Atom.Atom<A>>, f: Getter<(_: A) => B>) {
    const { registry } = registryContext.get();
    this.#registry = registry;
    this.#atom = $derived(extract(atom));
    this.#f = $derived(extract(f));
    this.#atomB = $derived(Atom.map(this.#atom, this.#f));
    this.#store = $derived(useStore(this.#registry, this.#atomB));
  }

  get current(): B {
    return this.#store.current;
  }
}

type Getter<A> = () => A;

export function useAtomValue<A>(atom: MaybeGetter<Atom.Atom<A>>): UseSingleAtomValueStore<A>;

export function useAtomValue<A, B, F extends Getter<(_: A) => B> | undefined>(
  atom: MaybeGetter<Atom.Atom<A>>,
  f: F,
): UseMappedAtomValueStore<A, ReturnType<ReturnType<NonNullable<F>>>>;

export function useAtomValue<A, B, F extends Getter<(_: A) => B> | undefined>(
  atom: MaybeGetter<Atom.Atom<A>>,
  f?: F,
): F extends undefined
  ? UseSingleAtomValueStore<A>
  : UseMappedAtomValueStore<A, ReturnType<ReturnType<NonNullable<F>>>> {
  if (!f) {
    return new UseSingleAtomValueStore<A>(atom) as F extends undefined
      ? UseSingleAtomValueStore<A>
      : UseMappedAtomValueStore<A, ReturnType<ReturnType<NonNullable<F>>>>;
  }

  return new UseMappedAtomValueStore<A, B>(atom, f) as F extends undefined
    ? UseSingleAtomValueStore<A>
    : UseMappedAtomValueStore<A, ReturnType<ReturnType<NonNullable<F>>>>;
}
