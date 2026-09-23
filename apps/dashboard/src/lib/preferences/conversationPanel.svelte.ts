import { Schema } from "effect";
import { PersistedState } from "runed";
import {
  type ConversationPanelPreferences,
  ConversationPanelPreferencesSchema,
} from "$lib/preferences/types";

export const CONVERSATION_PANEL_STORAGE_PREFIX = "reintersect::preferences::conversation-panel";

export const PANEL_DEFAULT_PERCENT = 38;

export const PANEL_MIN_PERCENT = 24;

export const PANEL_MAX_PERCENT = 60;

export const PANEL_ACTIVE_TAB_MEMORY = 50;

export const conversationPanelStorageKey = (userId: string) =>
  `${CONVERSATION_PANEL_STORAGE_PREFIX}::${userId}`;

const DEFAULT_PREFERENCES: ConversationPanelPreferences = {
  open: false,
  size: PANEL_DEFAULT_PERCENT,
  activeTabs: {},
};

const clampSize = (size: number) =>
  Number.isFinite(size)
    ? Math.min(PANEL_MAX_PERCENT, Math.max(PANEL_MIN_PERCENT, size))
    : PANEL_DEFAULT_PERCENT;

interface PreferenceCell {
  current: unknown;
}

class ConversationPanelStore {
  #userId: string | null = null;
  #stored = $state<PreferenceCell>({ current: DEFAULT_PREFERENCES });

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(
      conversationPanelStorageKey(userId),
      DEFAULT_PREFERENCES,
    );
  }

  #read(): ConversationPanelPreferences {
    const stored = this.#stored.current;

    return Schema.is(ConversationPanelPreferencesSchema)(stored) ? stored : DEFAULT_PREFERENCES;
  }

  #write(next: Partial<ConversationPanelPreferences>) {
    this.#stored.current = { ...this.#read(), ...next };
  }

  get open() {
    return this.#read().open;
  }

  get size() {
    return clampSize(this.#read().size);
  }

  activeTabFor(conversationId: string) {
    return this.#read().activeTabs[conversationId];
  }

  setOpen(open: boolean) {
    if (this.open !== open) this.#write({ open });
  }

  setSize(size: number) {
    const next = clampSize(size);

    if (this.size !== next) this.#write({ size: next });
  }

  setActiveTab(conversationId: string, tabId: string) {
    const { activeTabs } = this.#read();

    if (activeTabs[conversationId] === tabId) return;

    const recent = Object.entries(activeTabs)
      .filter(([key]) => key !== conversationId)
      .slice(-(PANEL_ACTIVE_TAB_MEMORY - 1));

    this.#write({ activeTabs: Object.fromEntries([...recent, [conversationId, tabId]]) });
  }
}

const conversationPanelStore = new ConversationPanelStore();

export const useConversationPanelPreferences = () => conversationPanelStore;
