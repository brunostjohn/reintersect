import { SvelteSet } from "svelte/reactivity";

export type PersonCardHoldReason = "rename" | "sheet" | "merge" | "forget";

export class PersonCardHolds {
  readonly #reasons = new SvelteSet<PersonCardHoldReason>();

  get held() {
    return this.#reasons.size > 0;
  }

  set = (reason: PersonCardHoldReason, holding: boolean) => {
    if (holding) this.#reasons.add(reason);
    else this.#reasons.delete(reason);
  };
}
