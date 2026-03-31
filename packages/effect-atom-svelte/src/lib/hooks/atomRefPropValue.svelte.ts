import type * as AtomRef from "@effect-atom/atom/AtomRef";
import { extract, type MaybeGetter } from "runed";
import { createSubscriber } from "svelte/reactivity";

export class AtomRefPropValueStore<A, K extends keyof A> {
  #ref: AtomRef.AtomRef<A>;
  #prop: K;
  #refProp: AtomRef.AtomRef<A[K]>;
  #subscribe: () => void;

  constructor(ref: MaybeGetter<AtomRef.AtomRef<A>>, prop: MaybeGetter<K>) {
    this.#ref = $derived(extract(ref));
    this.#prop = $derived(extract(prop));
    this.#refProp = $derived(this.#ref.prop(this.#prop));
    this.#subscribe = $derived(
      createSubscriber((update) => {
        const off = this.#refProp.subscribe(update);

        return () => off();
      }),
    );
  }

  get current() {
    this.#subscribe();

    return this.#refProp.value;
  }
}

export const useAtomRefPropValue = <A, K extends keyof A>(
  ref: MaybeGetter<AtomRef.AtomRef<A>>,
  prop: MaybeGetter<K>,
): AtomRefPropValueStore<A, K> => new AtomRefPropValueStore(ref, prop);
