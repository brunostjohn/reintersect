import { untrack } from "svelte";
import {
  CIRCLE_NAV_EXPANSION_START,
  type CircleNavExpansion,
  followCircleNav,
  isCircleNavOpen,
  toggleCircleNav,
} from "$lib/preferences/circleNavExpansion";

class CircleNavExpansionStore {
  #userId: string | null = null;
  #state = $state.raw<CircleNavExpansion>(CIRCLE_NAV_EXPANSION_START);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#state = CIRCLE_NAV_EXPANSION_START;
  }

  isExpanded(teamId: string, headedTo: boolean) {
    return isCircleNavOpen(this.#state, { teamId, headedTo });
  }

  follow(teamId: string, headedTo: boolean) {
    this.#commit(followCircleNav(this.#untracked, { teamId, headedTo }));
  }

  setExpanded(teamId: string, open: boolean) {
    this.#commit(toggleCircleNav(this.#untracked, { teamId, open }));
  }

  get #untracked() {
    return untrack(() => this.#state);
  }

  #commit(next: CircleNavExpansion) {
    if (next !== this.#untracked) this.#state = next;
  }
}

const circleNavExpansionStore = new CircleNavExpansionStore();

export const useCircleNavExpansion = () => circleNavExpansionStore;
