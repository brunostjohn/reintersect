import { Array, Schema } from "effect";
import { PersistedState } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";

export const CIRCLE_LISTS_STORAGE_PREFIX = "reintersect::preferences::circle-lists";

export const circleListsStorageKey = (userId: string) =>
  `${CIRCLE_LISTS_STORAGE_PREFIX}::${userId}`;

const CircleListsSchema = Schema.Struct({
  activeHidden: Schema.optional(Schema.Boolean),
  expandedSections: Schema.optional(Schema.Array(Schema.String)),
});

type CircleListsState = typeof CircleListsSchema.Type;

class CircleListsStore {
  #userId: string | null = null;
  #stored = $state<PersistedState<unknown> | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(circleListsStorageKey(userId), {});
  }

  #read(): CircleListsState {
    const stored = this.#stored?.current;

    return Schema.is(CircleListsSchema)(stored) ? stored : {};
  }

  #write(next: CircleListsState) {
    if (this.#stored) this.#stored.current = { ...this.#read(), ...next };
  }

  get activeHidden() {
    return this.#read().activeHidden === true;
  }

  setActiveHidden(hidden: boolean) {
    this.#write({ activeHidden: hidden });
  }

  isExpanded(section: string) {
    return Array.contains(this.#read().expandedSections ?? [], section);
  }

  setExpanded(section: string, expanded: boolean) {
    const others = Array.filter(this.#read().expandedSections ?? [], (key) => key !== section);

    this.#write({ expandedSections: expanded ? Array.append(others, section) : others });
  }
}

const circleListsStore = new CircleListsStore();

export const useCircleLists = () => {
  const auth = useAuthContext();

  if (auth?.userId) circleListsStore.bindUser(auth.userId);

  return circleListsStore;
};
