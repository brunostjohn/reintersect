import type * as AtomRef from "@effect-atom/atom/AtomRef";
import { extract, type MaybeGetter } from "runed";

export class AtomRefPropStore<A, K extends keyof A> {
  #ref: AtomRef.AtomRef<A>;
  #prop: K;
  #refProp: AtomRef.AtomRef<A[K]>;

  constructor(ref: MaybeGetter<AtomRef.AtomRef<A>>, prop: MaybeGetter<K>) {
    this.#ref = $derived(extract(ref));
    this.#prop = $derived(extract(prop));
    this.#refProp = $derived(this.#ref.prop(this.#prop));
  }

  get current() {
    return this.#refProp.value;
  }
}

export const useAtomRefProp = <A, K extends keyof A>(
  ref: MaybeGetter<AtomRef.AtomRef<A>>,
  prop: MaybeGetter<K>,
): AtomRefPropStore<A, K> => new AtomRefPropStore(ref, prop);
