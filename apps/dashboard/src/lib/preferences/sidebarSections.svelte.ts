import { Schema } from "effect";
import { PersistedState } from "runed";
import {
  type SidebarSectionKey,
  SidebarSectionsSchema,
  type SidebarSectionsState,
} from "$lib/preferences/types";

export const SIDEBAR_SECTIONS_STORAGE_PREFIX = "reintersect::preferences::sidebar-sections";

export const sidebarSectionsStorageKey = (userId: string) =>
  `${SIDEBAR_SECTIONS_STORAGE_PREFIX}::${userId}`;

class SidebarSectionsStore {
  #userId: string | null = null;
  #stored = $state<PersistedState<unknown> | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(sidebarSectionsStorageKey(userId), {});
  }

  #read(): SidebarSectionsState {
    const stored = this.#stored?.current;

    return Schema.is(SidebarSectionsSchema)(stored) ? stored : {};
  }

  isCollapsed(section: SidebarSectionKey) {
    return this.#read()[section] === true;
  }

  setCollapsed(section: SidebarSectionKey, collapsed: boolean) {
    if (this.#stored) this.#stored.current = { ...this.#read(), [section]: collapsed };
  }
}

const sidebarSectionsStore = new SidebarSectionsStore();

export const useSidebarSections = () => sidebarSectionsStore;
