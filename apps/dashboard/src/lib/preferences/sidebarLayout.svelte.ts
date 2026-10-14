import type { SidebarSectionKey } from "$lib/preferences/types";
import { Schema } from "effect";
import { PersistedState } from "runed";
import {
  clampSidebarWidth,
  mergeSectionOrder,
  SIDEBAR_WIDTH_DEFAULT_PX,
} from "$lib/preferences/sidebarLayout";
import { SidebarSectionOrderSchema } from "$lib/preferences/types";

export const SIDEBAR_SECTION_ORDER_STORAGE_PREFIX =
  "reintersect::preferences::sidebar-section-order";

export const SIDEBAR_WIDTH_STORAGE_PREFIX = "reintersect::preferences::sidebar-width";

export const sidebarSectionOrderStorageKey = (userId: string) =>
  `${SIDEBAR_SECTION_ORDER_STORAGE_PREFIX}::${userId}`;

export const sidebarWidthStorageKey = (userId: string) =>
  `${SIDEBAR_WIDTH_STORAGE_PREFIX}::${userId}`;

const isStoredOrder = Schema.is(SidebarSectionOrderSchema);

const isStoredWidth = Schema.is(Schema.Number);

class SidebarLayoutStore {
  #userId: string | null = null;
  #order = $state<PersistedState<unknown> | null>(null);
  #width = $state<PersistedState<unknown> | null>(null);
  #liveWidth = $state<number | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#order = new PersistedState<unknown>(sidebarSectionOrderStorageKey(userId), []);
    this.#width = new PersistedState<unknown>(
      sidebarWidthStorageKey(userId),
      SIDEBAR_WIDTH_DEFAULT_PX,
    );
    this.#liveWidth = null;
  }

  get order() {
    const stored = this.#order?.current;

    return mergeSectionOrder(isStoredOrder(stored) ? stored : []);
  }

  setOrder(order: ReadonlyArray<SidebarSectionKey>) {
    if (this.#order) this.#order.current = [...order];
  }

  get width() {
    const stored = this.#width?.current;

    return isStoredWidth(stored) ? clampSidebarWidth(stored) : SIDEBAR_WIDTH_DEFAULT_PX;
  }

  get displayWidth() {
    return this.#liveWidth ?? this.width;
  }

  previewWidth(width: number) {
    this.#liveWidth = clampSidebarWidth(width);
  }

  commitWidth() {
    const next = this.#liveWidth;

    this.#liveWidth = null;
    if (next === null || next === this.width) return null;

    if (this.#width) this.#width.current = next;

    return next;
  }

  resetWidth() {
    this.#liveWidth = null;
    if (this.width === SIDEBAR_WIDTH_DEFAULT_PX) return null;

    if (this.#width) this.#width.current = SIDEBAR_WIDTH_DEFAULT_PX;

    return SIDEBAR_WIDTH_DEFAULT_PX;
  }
}

const sidebarLayoutStore = new SidebarLayoutStore();

export const useSidebarLayout = () => sidebarLayoutStore;
