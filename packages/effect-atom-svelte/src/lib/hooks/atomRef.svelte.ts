import type * as AtomRef from "@effect-atom/atom/AtomRef";
import { extract, type MaybeGetter } from "runed";
import { createSubscriber } from "svelte/reactivity";

export class AtomRefStore<A> {
  #ref: AtomRef.ReadonlyRef<A>;
  #subscribe: () => void;

  constructor(ref: MaybeGetter<AtomRef.ReadonlyRef<A>>) {
    this.#ref = $derived(extract(ref));
    this.#subscribe = $derived(
      createSubscriber((update) => {
        const off = this.#ref.subscribe(update);

        return () => off();
      }),
    );
  }

  get current() {
    this.#subscribe();

    return this.#ref.value;
  }
}

export const useAtomRef = <A>(ref: MaybeGetter<AtomRef.ReadonlyRef<A>>): AtomRefStore<A> =>
  new AtomRefStore(ref);
